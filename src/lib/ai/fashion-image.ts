import {createHash} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import path from 'node:path'
import sharp from 'sharp'
import type {FashionImageProvider, FashionImageProviderRequest, FashionReferenceImage} from '@/engines/fashion/FashionImageProvider'
import type {LinaImagePlan} from '@/engines/fashion/lina-v2'
import {readCachedContext, writeCachedContext} from './context-cache'

export const FASHION_IMAGE_MODEL = '@cf/black-forest-labs/flux-2-klein-4b'
const PACK_PUBLIC_BASE = '/lina-v2-character-pack/'
const cache = new Map<string, string>()
const pending = new Map<string, Promise<FashionOutfitResult>>()

export type FashionImageErrorCode =
  | 'CONFIGURATION_REQUIRED'
  | 'INVALID_REFERENCE'
  | 'CONTENT_REJECTED'
  | 'QUOTA_UNAVAILABLE'
  | 'RATE_LIMITED'
  | 'PROVIDER_FAILED'

export class FashionImageError extends Error {
  constructor(
    message: string,
    public readonly code: FashionImageErrorCode,
    public readonly retryable: boolean,
    public readonly status: number,
  ) {
    super(message)
    this.name = 'FashionImageError'
  }
}

export interface FashionOutfitResult {
  imageUrl: string
  provider: 'cloudflare'
  model: string
  planSignature: string
}

const fashionCacheDirectory = () => path.join(process.cwd(), '.data', 'fashion-outfits')

async function normalizeReference(bytes: Buffer): Promise<Buffer> {
  try {
    return await sharp(bytes)
      .rotate()
      .resize({width: 511, height: 511, fit: 'inside', withoutEnlargement: true})
      .jpeg({quality: 90})
      .toBuffer()
  } catch {
    throw new FashionImageError('Ảnh tham chiếu không đọc được. Hãy dùng JPEG, PNG hoặc WebP hợp lệ.', 'INVALID_REFERENCE', false, 400)
  }
}

async function normalizeOutput(bytes: Buffer): Promise<Buffer> {
  for (const quality of [88, 80, 72, 64, 56]) {
    try {
      const result = await sharp(bytes).rotate().resize({width: 1080, height: 1920, fit: 'inside', withoutEnlargement: true}).jpeg({quality}).toBuffer()
      if (result.length < 450_000) return result
    } catch {
      break
    }
  }
  throw new FashionImageError('Provider chưa trả ảnh outfit hợp lệ.', 'PROVIDER_FAILED', true, 502)
}

function decodeProductReference(dataUrl: string): Buffer {
  const match = dataUrl.match(/^data:image\/(?:jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/u)
  if (!match) throw new FashionImageError('Ảnh seller không hợp lệ.', 'INVALID_REFERENCE', false, 400)
  const bytes = Buffer.from(match[1], 'base64')
  if (bytes.length < 32 || bytes.length > 5_000_000) throw new FashionImageError('Ảnh seller phải nhỏ hơn 5 MB.', 'INVALID_REFERENCE', false, 400)
  return bytes
}

async function loadAnchor(publicPath: string): Promise<Buffer> {
  if (!publicPath.startsWith(PACK_PUBLIC_BASE) || !/^\/lina-v2-character-pack\/(?:anchors|backgrounds)\/[a-z0-9-]+\.jpg$/u.test(publicPath)) {
    throw new FashionImageError('Lina planner trả anchor không hợp lệ.', 'INVALID_REFERENCE', false, 500)
  }
  return readFile(path.join(process.cwd(), 'public', publicPath.slice(1)))
}

function providerError(status: number, payload: unknown): FashionImageError {
  const errors = (payload as {errors?: Array<{code?: number}>} | null)?.errors
  const codes = Array.isArray(errors) ? errors.map(error => Number(error?.code)) : []
  if (codes.includes(3030)) return new FashionImageError('Cloudflare từ chối tạo ảnh outfit này.', 'CONTENT_REJECTED', false, 422)
  if (codes.includes(3036)) return new FashionImageError('Cloudflare đã hết hạn mức Workers AI hôm nay.', 'QUOTA_UNAVAILABLE', false, 429)
  if (status === 429 || codes.includes(3040)) return new FashionImageError('Cloudflare đang giới hạn lượt tạo ảnh. Hãy thử lại sau.', 'RATE_LIMITED', true, 429)
  if (status === 401 || status === 403) return new FashionImageError('Cloudflare chưa được cấu hình đúng quyền Workers AI.', 'CONFIGURATION_REQUIRED', false, 503)
  return new FashionImageError(`Cloudflare không tạo được ảnh outfit (HTTP ${status}).`, 'PROVIDER_FAILED', true, 502)
}

class CloudflareFashionImageProvider implements FashionImageProvider {
  async generate(request: FashionImageProviderRequest) {
    const accountId = process.env.CLOUDFLARE_ACCOUNT_ID?.trim()
    const apiToken = process.env.CLOUDFLARE_API_TOKEN?.trim()
    if (!accountId || !apiToken || !/^[a-f0-9]{32}$/iu.test(accountId)) {
      throw new FashionImageError('Chưa cấu hình Cloudflare Workers AI cho fashion.', 'CONFIGURATION_REQUIRED', false, 503)
    }
    if (request.references.length < 2 || request.references.length > 4) {
      throw new FashionImageError('Fashion provider cần từ 2 đến 4 ảnh tham chiếu.', 'INVALID_REFERENCE', false, 400)
    }

    const form = new FormData()
    form.append('prompt', request.prompt)
    form.append('width', String(request.width))
    form.append('height', String(request.height))
    request.references.forEach((reference, index) => {
      form.append(`input_image_${index}`, new Blob([new Uint8Array(reference.bytes)], {type: reference.mimeType}), `${reference.role}.jpg`)
    })

    let response: Response
    try {
      response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${FASHION_IMAGE_MODEL}`, {
        method: 'POST',
        signal: AbortSignal.timeout(55000),
        headers: {Authorization: `Bearer ${apiToken}`},
        body: form,
      })
    } catch {
      throw new FashionImageError('Không kết nối được Cloudflare hoặc lượt tạo ảnh quá thời gian.', 'PROVIDER_FAILED', true, 502)
    }
    const payload = await response.json().catch(() => ({})) as {success?: boolean; result?: {image?: string}}
    if (!response.ok || payload.success === false) throw providerError(response.status, payload)
    const encoded = payload.result?.image
    if (typeof encoded !== 'string' || !encoded || encoded.length > 20_000_000 || !/^[A-Za-z0-9+/=]+$/u.test(encoded)) {
      throw new FashionImageError('Cloudflare chưa trả ảnh outfit hợp lệ.', 'PROVIDER_FAILED', true, 502)
    }
    return {bytes: Buffer.from(encoded, 'base64'), provider: 'cloudflare' as const, model: FASHION_IMAGE_MODEL}
  }
}

export const cloudflareFashionImageProvider: FashionImageProvider = new CloudflareFashionImageProvider()

function referenceRolePrompt(references: FashionReferenceImage[]): string {
  return references.map((reference, index) => {
    if (reference.role === 'seller_product') return `Input image ${index} is the authoritative seller product image.`
    if (reference.role === 'lina_identity') return `Input image ${index} defines Lina's identity for this angle.`
    if (reference.role === 'background') return `Input image ${index} is the authoritative fixed background environment plate. Composite Lina standing seamlessly inside this exact living room, preserving the identical sofa, walls, lighting, and floor.`
    return `Input image ${index} defines pose and framing only; its face must not override the identity reference.`
  }).join(' ')
}

export async function generateFashionOutfit(
  plan: LinaImagePlan,
  productDataUrl: string,
  provider: FashionImageProvider = cloudflareFashionImageProvider,
): Promise<FashionOutfitResult> {
  if (!plan.ready || !plan.prompt) throw new FashionImageError('Fashion plan chưa sẵn sàng.', 'INVALID_REFERENCE', false, 422)
  const seller = await normalizeReference(decodeProductReference(productDataUrl))
  const identity = await Promise.all(plan.anchors.identity.map(async publicPath => normalizeReference(await loadAnchor(publicPath))))
  const poses = await Promise.all(plan.anchors.pose.map(async publicPath => normalizeReference(await loadAnchor(publicPath))))
  const backgrounds = await Promise.all((plan.anchors.background || []).map(async publicPath => normalizeReference(await loadAnchor(publicPath))))
  const references: FashionReferenceImage[] = [
    {role: 'seller_product', bytes: seller, mimeType: 'image/jpeg'},
    ...identity.map(bytes => ({role: 'lina_identity' as const, bytes, mimeType: 'image/jpeg' as const})),
    ...poses.map(bytes => ({role: 'lina_pose' as const, bytes, mimeType: 'image/jpeg' as const})),
    ...backgrounds.map(bytes => ({role: 'background' as const, bytes, mimeType: 'image/jpeg' as const})),
  ]
  if (references.length > 4) throw new FashionImageError('Fashion plan vượt quá bốn ảnh tham chiếu của provider.', 'INVALID_REFERENCE', false, 422)
  const prompt = `${referenceRolePrompt(references)}\n\n${plan.prompt}`
  const keyHash = createHash('sha256').update(FASHION_IMAGE_MODEL).update(prompt)
  for (const reference of references) keyHash.update(reference.role).update(reference.bytes)
  const planSignature = keyHash.digest('hex')
  if (cache.has(planSignature)) return {imageUrl: cache.get(planSignature)!, provider: 'cloudflare', model: FASHION_IMAGE_MODEL, planSignature}
  if (pending.has(planSignature)) return pending.get(planSignature)!

  const task = (async () => {
    if (process.env.NODE_ENV !== 'test') {
      const saved = await readCachedContext(planSignature, fashionCacheDirectory())
      if (saved) {
        const imageUrl = `data:image/jpeg;base64,${saved.toString('base64')}`
        cache.set(planSignature, imageUrl)
        return {imageUrl, provider: 'cloudflare' as const, model: FASHION_IMAGE_MODEL, planSignature}
      }
    }
    const generated = await provider.generate({prompt, references, width: 1080, height: 1920})
    const output = await normalizeOutput(generated.bytes)
    if (process.env.NODE_ENV !== 'test') await writeCachedContext(planSignature, output, fashionCacheDirectory())
    const imageUrl = `data:image/jpeg;base64,${output.toString('base64')}`
    if (cache.size >= 12) cache.delete(cache.keys().next().value!)
    cache.set(planSignature, imageUrl)
    return {imageUrl, provider: generated.provider, model: generated.model, planSignature}
  })()
  pending.set(planSignature, task)
  try {return await task} finally {pending.delete(planSignature)}
}

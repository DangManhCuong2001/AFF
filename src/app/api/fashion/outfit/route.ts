import {NextRequest, NextResponse} from 'next/server'
import {z} from 'zod'
import {planLinaOutfitImage} from '@/engines/fashion/lina-v2'
import {FashionImageError, generateFashionOutfit} from '@/lib/ai/fashion-image'

export const runtime = 'nodejs'
export const maxDuration = 60

const requestSchema = z.object({
  productKind: z.enum(['apparel', 'bag', 'jewelry', 'watch', 'eyewear', 'shoes', 'hair_accessory']),
  shot: z.enum(['full_body_front', 'full_body_3q_left', 'side_left', 'back', 'half_body_front', 'face_detail', 'hand_detail']),
  sellerViews: z.array(z.enum(['front', 'three_quarter', 'side', 'back', 'detail', 'pair'])).min(1).max(6),
  verifiedVisibleDetails: z.array(z.string().min(1).max(180)).max(12).default([]),
  productReference: z.object({
    assetId: z.string().min(1).max(160),
    dataUrl: z.string().max(7_000_000).regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/u),
  }),
}).strict()

export async function POST(request: NextRequest) {
  try {
    const parsed = requestSchema.safeParse(await request.json())
    if (!parsed.success) {
      return NextResponse.json({status: 'failed', issues: ['INVALID_REQUEST']}, {status: 400})
    }
    const {productReference, ...input} = parsed.data
    const plan = planLinaOutfitImage({...input, background: 'studio'})
    if (!plan.ready) {
      return NextResponse.json({status: 'blocked', issues: plan.issues, anchors: plan.anchors}, {status: 422})
    }
    const generated = await generateFashionOutfit(plan, productReference.dataUrl)
    return NextResponse.json({
      status: 'generated',
      imageUrl: generated.imageUrl,
      issues: [],
      anchors: plan.anchors,
      planSignature: generated.planSignature,
      provider: generated.provider,
      model: generated.model,
    }, {headers: {'Cache-Control': 'no-store'}})
  } catch (error) {
    if (error instanceof FashionImageError) {
      return NextResponse.json({status: 'failed', issues: [error.code], message: error.message, retryable: error.retryable}, {status: error.status})
    }
    return NextResponse.json({status: 'failed', issues: ['PROVIDER_FAILED'], message: 'Không thể tạo ảnh outfit.'}, {status: 502})
  }
}

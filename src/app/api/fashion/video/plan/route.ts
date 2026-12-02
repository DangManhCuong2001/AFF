import {readFile} from 'node:fs/promises'
import path from 'node:path'
import {NextRequest, NextResponse} from 'next/server'
import {z} from 'zod'
import {verifyFashionReviewAttestation} from '@/engines/fashion/fashion-attestation'
import {planLinaFashionVideo} from '@/engines/fashion/lina-v2-video'

export const runtime = 'nodejs'
export const maxDuration = 30

const dataImageUrl = z.string().max(7_000_000).regex(/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/u)

const reviewSummarySchema = z.object({
  verdict: z.literal('pass'),
  confidence: z.enum(['high', 'low']).default('high'),
  identity: z.enum(['match', 'drift', 'unclear']).default('match'),
  product: z.enum(['match', 'mismatch', 'unclear']).default('match'),
  anatomy: z.enum(['valid', 'invalid', 'unclear']).default('valid'),
  view: z.enum(['supported', 'unsupported', 'unclear']).default('supported'),
  issues: z.array(z.any()).max(10).default([]),
})

const outfitSchema = z.object({
  imageUrl: dataImageUrl,
  shot: z.enum(['full_body_front', 'full_body_3q_left', 'side_left', 'back', 'half_body_front', 'face_detail', 'hand_detail']),
  planSignature: z.string().regex(/^[a-f0-9]{64}$/u),
  review: reviewSummarySchema,
  attestation: z.string().min(1).max(2048),
}).strict()

const requestSchema = z.object({
  productKind: z.enum(['apparel', 'bag', 'jewelry', 'watch', 'eyewear', 'shoes', 'hair_accessory']),
  sellerViews: z.array(z.enum(['front', 'three_quarter', 'side', 'back', 'detail', 'pair'])).min(1).max(6),
  sellerProductImage: dataImageUrl,
  hero: outfitSchema,
  detail: outfitSchema,
  verifiedVisibleDetails: z.array(z.string().max(180)).max(12).optional(),
}).strict()

function sameOrigin(request: NextRequest) {
  const origin = request.headers.get('origin')
  if (!origin) return true
  const host = request.headers.get('host') || request.nextUrl.host
  return origin === `${request.nextUrl.protocol}//${host}`
}

export async function POST(request: NextRequest) {
  try {
    if (!sameOrigin(request)) {
      return NextResponse.json({error: 'INVALID_ORIGIN'}, {status: 403})
    }

    const parsed = requestSchema.safeParse(await request.json())
    if (!parsed.success) {
      return NextResponse.json({
        error: 'INVALID_FASHION_VIDEO_REQUEST',
        issues: parsed.error.issues.map(i => `${i.path.join('.')}: ${i.message}`),
      }, {status: 400})
    }

    const {productKind, sellerViews, sellerProductImage, hero, detail, verifiedVisibleDetails} = parsed.data

    // 1. Verify Hero Attestation
    const isHeroAttested = verifyFashionReviewAttestation({
      candidateImageUrl: hero.imageUrl,
      planSignature: hero.planSignature,
      attestation: hero.attestation,
    })
    if (!isHeroAttested) {
      return NextResponse.json({
        error: 'HERO_ATTESTATION_INVALID',
        message: 'Chứng thực chất lượng của Hero outfit không hợp lệ hoặc đã bị thay đổi.',
      }, {status: 403})
    }

    // 2. Verify Detail Attestation
    const isDetailAttested = verifyFashionReviewAttestation({
      candidateImageUrl: detail.imageUrl,
      planSignature: detail.planSignature,
      attestation: detail.attestation,
    })
    if (!isDetailAttested) {
      return NextResponse.json({
        error: 'DETAIL_ATTESTATION_INVALID',
        message: 'Chứng thực chất lượng của Detail outfit không hợp lệ hoặc đã bị thay đổi.',
      }, {status: 403})
    }

    // 3. Plan Video
    const videoPlan = planLinaFashionVideo({
      productKind,
      sellerViews,
      sellerProductImage,
      hero: {
        imageUrl: hero.imageUrl,
        shot: hero.shot,
        planSignature: hero.planSignature,
        review: hero.review,
      },
      detail: {
        imageUrl: detail.imageUrl,
        shot: detail.shot,
        planSignature: detail.planSignature,
        review: detail.review,
      },
      verifiedVisibleDetails,
    })

    if (!videoPlan.ready) {
      return NextResponse.json({
        error: 'FASHION_VIDEO_PLAN_BLOCKED',
        issues: videoPlan.issues,
      }, {status: 422})
    }

    // 4. Resolve anchor paths into base64 data URLs for bridge
    const resolvedClips = await Promise.all(
      videoPlan.clips.map(async (clip) => {
        const ingredients = await Promise.all(
          clip.ingredients.map(async (ingredient) => {
            if (ingredient.image.startsWith('/lina-v2-character-pack/anchors/')) {
              const anchorPath = path.join(process.cwd(), 'public', ingredient.image.slice(1))
              const buffer = await readFile(anchorPath)
              return {
                role: ingredient.role,
                image: `data:image/jpeg;base64,${buffer.toString('base64')}`,
              }
            }
            return ingredient
          }),
        )
        return {
          ...clip,
          ingredients,
        }
      }),
    )

    // 5. Prepare fashion-ingredients Bridge jobs
    const bridgeJobs = resolvedClips.map((clip) => ({
      clipId: clip.id,
      kind: 'generate' as const,
      engine: 'fashion-ingredients' as const,
      images: clip.ingredients.map(ing => ing.image),
      prompt: clip.prompt,
      confirmGeneration: true,
      durationSec: clip.durationSec,
    }))

    return NextResponse.json({
      status: 'ready',
      plan: {
        ...videoPlan,
        clips: resolvedClips,
      },
      bridgeJobs,
    }, {headers: {'Cache-Control': 'no-store'}})
  } catch (error) {
    const message = error instanceof Error ? error.message : 'FASHION_VIDEO_PLAN_FAILED'
    return NextResponse.json({error: message}, {status: 500})
  }
}


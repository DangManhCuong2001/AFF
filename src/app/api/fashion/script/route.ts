import {NextRequest, NextResponse} from 'next/server'
import {z} from 'zod'
import {
  generateFashionAffiliateScript,
  type FashionAffiliateConcept,
} from '@/engines/fashion/fashion-planner'

export const runtime = 'nodejs'
export const maxDuration = 30

const schema = z.object({
  productName: z.string().trim().min(1).max(200),
  productKind: z.enum(['apparel', 'bag', 'jewelry', 'watch', 'eyewear', 'shoes', 'hair_accessory']),
  price: z.string().trim().max(30).optional(),
  originalPrice: z.string().trim().max(30).optional(),
  verifiedVisibleDetails: z.array(z.string().min(1).max(180)).max(12).default([]),
  concept: z.enum(['fit-hack', 'ootd-lookbook', 'fabric-quality', 'must-have']).default('fit-hack'),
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

    const parsed = schema.safeParse(await request.json())
    if (!parsed.success) {
      return NextResponse.json({
        error: 'INVALID_REQUEST',
        issues: parsed.error.issues.map(i => `${i.path.join('.')}: ${i.message}`),
      }, {status: 400})
    }

    const {productName, productKind, price, originalPrice, verifiedVisibleDetails, concept} = parsed.data

    // 1. Generate baseline deterministic script
    const script = generateFashionAffiliateScript({
      productName,
      productKind,
      price,
      originalPrice,
      verifiedVisibleDetails,
      concept: concept as FashionAffiliateConcept,
    })

    // 2. Optionally polish with Gemini if key is available
    const apiKey = process.env.GEMINI_API_KEY?.trim()
    if (apiKey) {
      try {
        const prompt = `Bạn là chuyên gia sáng tạo kịch bản video TikTok Affiliate cho sản phẩm thời trang nữ.
Sản phẩm: "${productName}" (Loại: ${productKind}, Giá: ${price || 'không có'}, Chi tiết: ${verifiedVisibleDetails.join(', ') || 'không có'}).
Concept: ${concept}.

Hãy viết lại kịch bản 16 giây chuẩn TikTok gồm đúng 2 cảnh (0s-8s và 8s-16s) thật hấp dẫn, tự nhiên, kích thích click giỏ hàng.
- Cảnh 1 (0-8s): Hook giật tít 3 giây đầu + khoe dáng toàn thân trên người mẫu (Full-body).
- Cảnh 2 (8-16s): Khoe cận cảnh chất vải/đường may + kêu gọi bấm vào giỏ hàng góc trái nhận deal.

Yêu cầu trả về JSON duy nhất theo cấu trúc:
{
  "hookHeadline": "câu hook giật tít ngắn gọn dưới 12 chữ",
  "scene1Narration": "lời thoại Cảnh 1 khoảng 25-35 từ tiếng Việt tự nhiên",
  "scene2Narration": "lời thoại Cảnh 2 khoảng 25-35 từ tiếng Việt tự nhiên",
  "ctaText": "lời kêu gọi hành động giỏ hàng TikTok dưới 20 từ"
}`

        const res = await fetch(
          'https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-lite-latest:generateContent',
          {
            method: 'POST',
            headers: {'Content-Type': 'application/json', 'x-goog-api-key': apiKey},
            signal: AbortSignal.timeout(10_000),
            body: JSON.stringify({
              contents: [{role: 'user', parts: [{text: prompt}]}],
              generationConfig: {temperature: 0.7, maxOutputTokens: 1024, responseMimeType: 'application/json'},
            }),
          },
        )

        if (res.ok) {
          const body = await res.json()
          const text = body.candidates?.[0]?.content?.parts?.map((p: {text?: string}) => p.text || '').join('')
          if (text) {
            const aiData = JSON.parse(text)
            if (aiData.hookHeadline) script.hookHeadline = aiData.hookHeadline
            if (aiData.scene1Narration) script.scenes[0].spokenNarration = aiData.scene1Narration
            if (aiData.scene2Narration) script.scenes[1].spokenNarration = aiData.scene2Narration
            if (aiData.ctaText) {
              script.ctaText = aiData.ctaText
              script.scenes[1].ctaText = aiData.ctaText
            }
          }
        }
      } catch {
        // Fall back gracefully to deterministic script without breaking flow
      }
    }

    return NextResponse.json({status: 'success', script}, {headers: {'Cache-Control': 'no-store'}})
  } catch (error) {
    const message = error instanceof Error ? error.message : 'FAILED_TO_GENERATE_SCRIPT'
    return NextResponse.json({error: message}, {status: 500})
  }
}


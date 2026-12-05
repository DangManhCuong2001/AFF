import {NextRequest, NextResponse} from 'next/server'
import {z} from 'zod'
import {deleteVideoProject, upsertVideoProject} from '@/lib/ops/store'

const SceneSchema = z.object({
  id: z.string(),
  headline: z.string(),
  voice: z.string(),
  duration: z.number().nonnegative(),
})

const UpsertProjectSchema = z.object({
  id: z.string().min(1).max(120),
  productId: z.string().uuid().nullable().optional(),
  productName: z.string().min(1).max(500),
  category: z.string().default('home'),
  priceVnd: z.number().nonnegative().nullable().optional(),
  productUrl: z
    .string()
    .nullable()
    .optional()
    .transform((v) => (v ? v.slice(0, 3000) : v)),
  thumbnailUrl: z
    .string()
    .nullable()
    .optional()
    .transform((v) => (v ? v.slice(0, 3000) : v)),
  status: z.enum(['analyzed', 'voiced', 'ai_video_ready', 'rendered', 'published', 'failed']),
  voiceProvider: z.string().default('vibi-capcut'),
  visualMode: z.string().default('vids-experiment'),
  durationSec: z.number().nonnegative().default(0),
  sceneCount: z.number().int().nonnegative().default(0),
  caption: z
    .string()
    .nullable()
    .optional()
    .transform((v) => (v ? v.slice(0, 5000) : v)),
  hashtags: z.array(z.string()).default([]),
  storyboardScenes: z.array(SceneSchema).default([]),
  tiktokPublishId: z.string().max(200).nullable().optional(),
  tiktokMode: z.string().max(40).nullable().optional(),
  videoUrl: z.string().max(3000).nullable().optional(),
  estimatedCostVnd: z.number().nonnegative().optional(),
})

export async function POST(req: NextRequest) {
  try {
    const parsed = UpsertProjectSchema.safeParse(await req.json())
    if (!parsed.success) {
      return NextResponse.json({error: 'Dữ liệu dự án không hợp lệ.'}, {status: 400})
    }
    const result = await upsertVideoProject(parsed.data)
    return NextResponse.json(result)
  } catch (error) {
    return NextResponse.json(
      {error: error instanceof Error ? error.message : 'Không thể lưu dự án.'},
      {status: 500},
    )
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const id = req.nextUrl.searchParams.get('id')?.trim()
    if (!id) {
      return NextResponse.json({error: 'Thiếu mã dự án.'}, {status: 400})
    }
    const result = await deleteVideoProject(id)
    return NextResponse.json({ok: true, ...result})
  } catch (error) {
    return NextResponse.json(
      {error: error instanceof Error ? error.message : 'Không thể xóa dự án.'},
      {status: 500},
    )
  }
}


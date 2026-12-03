import {NextRequest, NextResponse} from 'next/server'
import {z} from 'zod'
import {recordApiUsageLog} from '@/lib/ops/store'

const LogSchema = z.object({
  projectId: z.string().max(120).nullable().optional(),
  service: z.enum([
    'tiktok-import',
    'gemini-analyze',
    'cloudflare-context',
    'vibi-capcut',
    'vibi-elevenlabs',
    'elevenlabs',
    'google-tts',
    'google-vids',
    'remotion-render',
    'tiktok-publish',
  ]),
  status: z.enum(['success', 'error']),
  durationMs: z.number().nonnegative().default(0),
  estimatedCostVnd: z.number().nonnegative().optional(),
  errorMessage: z.string().max(500).nullable().optional(),
  meta: z.record(z.string(), z.unknown()).optional(),
})

export async function POST(req: NextRequest) {
  try {
    const parsed = LogSchema.safeParse(await req.json())
    if (!parsed.success) {
      return NextResponse.json({error: 'Dữ liệu log không hợp lệ.'}, {status: 400})
    }
    const result = await recordApiUsageLog(parsed.data)
    return NextResponse.json(result)
  } catch (error) {
    return NextResponse.json(
      {error: error instanceof Error ? error.message : 'Không thể lưu log API.'},
      {status: 500},
    )
  }
}


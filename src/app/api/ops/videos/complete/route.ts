import {NextRequest, NextResponse} from 'next/server'
import {linkProjectVideo} from '@/lib/ops/store'

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {projectId?: string; videoUrl?: string}
    const projectId = String(body.projectId || '').trim()
    const videoUrl = String(body.videoUrl || '').trim()
    if (!projectId || !videoUrl) return NextResponse.json({error: 'Thiếu projectId hoặc videoUrl.'}, {status: 400})
    await linkProjectVideo(projectId, videoUrl)
    return NextResponse.json({ok: true, videoUrl})
  } catch (error) {
    return NextResponse.json(
      {error: error instanceof Error ? error.message : 'Không thể liên kết video với dự án.'},
      {status: 500},
    )
  }
}

import {NextRequest, NextResponse} from 'next/server'
import {createProjectVideoUploadUrl} from '@/lib/ops/store'

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {projectId?: string}
    const projectId = String(body.projectId || '').trim()
    if (!projectId) return NextResponse.json({error: 'Thiếu mã dự án.'}, {status: 400})
    return NextResponse.json(await createProjectVideoUploadUrl(projectId))
  } catch (error) {
    return NextResponse.json(
      {error: error instanceof Error ? error.message : 'Không thể tạo upload URL.'},
      {status: 500},
    )
  }
}

import {NextRequest, NextResponse} from 'next/server'
import {uploadProjectVideo} from '@/lib/ops/store'

export const maxDuration = 60

export async function POST(req: NextRequest) {
  try {
    const form = await req.formData()
    const projectId = String(form.get('projectId') || '').trim()
    const file = form.get('file')

    if (!projectId || !(file instanceof Blob) || file.size <= 0) {
      return NextResponse.json({error: 'Thiếu mã dự án hoặc file video MP4.'}, {status: 400})
    }
    if (file.size > 48 * 1024 * 1024) {
      return NextResponse.json({error: 'File MP4 vượt quá giới hạn 48 MB.'}, {status: 413})
    }

    const buffer = Buffer.from(await file.arrayBuffer())
    const result = await uploadProjectVideo(projectId, buffer, file.type || 'video/mp4')
    return NextResponse.json(result)
  } catch (error) {
    return NextResponse.json(
      {error: error instanceof Error ? error.message : 'Không thể lưu video MP4 lên Supabase Storage.'},
      {status: 500},
    )
  }
}


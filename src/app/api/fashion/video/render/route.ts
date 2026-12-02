import { NextRequest, NextResponse } from 'next/server'
import { stitchFashionClips } from '@/lib/video/fashion-video-stitcher'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

function sameOrigin(request: NextRequest) {
  const origin = request.headers.get('origin')
  if (!origin) return true
  const host = request.headers.get('host') || request.nextUrl.host
  return origin === `${request.nextUrl.protocol}//${host}`
}

export async function POST(request: NextRequest) {
  try {
    if (!sameOrigin(request)) {
      return NextResponse.json({ error: 'INVALID_ORIGIN' }, { status: 403 })
    }

    const formData = await request.formData()
    const heroFile = formData.get('heroClip') as File | null
    const detailFile = formData.get('detailClip') as File | null
    const bgmVolumeStr = formData.get('bgmVolume') as string | null
    const bgmVolume = bgmVolumeStr ? Number(bgmVolumeStr) : 0.15

    if (!heroFile || !detailFile) {
      return NextResponse.json(
        { error: 'MISSING_CLIPS', message: 'Cần đủ 2 file clip (Hero và Detail) để ghép video 16s.' },
        { status: 400 },
      )
    }

    const heroBuffer = Buffer.from(await heroFile.arrayBuffer())
    const detailBuffer = Buffer.from(await detailFile.arrayBuffer())

    if (heroBuffer.length < 1000 || detailBuffer.length < 1000) {
      return NextResponse.json(
        { error: 'INVALID_CLIPS', message: 'File video không hợp lệ hoặc rỗng.' },
        { status: 400 },
      )
    }

    const result = await stitchFashionClips({
      heroBuffer,
      detailBuffer,
      bgmVolume,
    })

    const uint8Array = new Uint8Array(result.outputBuffer)

    return new NextResponse(uint8Array, {
      status: 200,
      headers: {
        'Content-Type': 'video/mp4',
        'Content-Length': String(result.outputBuffer.length),
        'Content-Disposition': 'attachment; filename="fashion-affiliate-16s.mp4"',
        'Cache-Control': 'no-store',
      },
    })
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'STITCH_FAILED'
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}


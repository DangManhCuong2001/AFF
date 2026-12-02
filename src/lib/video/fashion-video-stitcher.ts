import { execFile } from 'child_process'
import { promisify } from 'util'
import fs from 'fs'
import path from 'path'
import os from 'os'
import { getFfmpegBinaryPath } from './ffmpeg'

const execFileAsync = promisify(execFile)

export interface StitchFashionClipsInput {
  heroBuffer: Buffer
  detailBuffer: Buffer
  bgmPath?: string
  bgmVolume?: number
}

export async function stitchFashionClips(input: StitchFashionClipsInput): Promise<{
  outputBuffer: Buffer
  durationSec: number
}> {
  const tmpDir = path.join(
    os.tmpdir(),
    `fashion-stitch-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  )
  fs.mkdirSync(tmpDir, { recursive: true })

  try {
    const heroPath = path.join(tmpDir, 'hero.mp4')
    const detailPath = path.join(tmpDir, 'detail.mp4')
    const outputPath = path.join(tmpDir, 'fashion_affiliate_16s.mp4')
    const listPath = path.join(tmpDir, 'concat_list.txt')

    fs.writeFileSync(heroPath, input.heroBuffer)
    fs.writeFileSync(detailPath, input.detailBuffer)
    fs.writeFileSync(listPath, `file '${heroPath}'\nfile '${detailPath}'\n`)

    const ffmpeg = getFfmpegBinaryPath()
    const bgmPath = input.bgmPath || path.join(process.cwd(), 'public', 'music', 'lofi-beat.mp3')
    const volume = input.bgmVolume ?? 0.15

    const args = [
      '-y',
      '-f',
      'concat',
      '-safe',
      '0',
      '-i',
      listPath,
    ]

    const hasBgm = fs.existsSync(bgmPath)
    if (hasBgm) {
      args.push(
        '-stream_loop',
        '-1',
        '-i',
        bgmPath,
        '-filter_complex',
        `[1:a]volume=${volume}[aout]`,
        '-map',
        '0:v',
        '-map',
        '[aout]',
        '-c:v',
        'copy',
        '-c:a',
        'aac',
        '-shortest',
      )
    } else {
      args.push('-c', 'copy')
    }

    args.push(outputPath)

    await execFileAsync(ffmpeg, args)

    const outputBuffer = fs.readFileSync(outputPath)
    return { outputBuffer, durationSec: 16 }
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true })
    } catch {
      // cleanup safe
    }
  }
}


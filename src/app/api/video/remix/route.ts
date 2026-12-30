import { NextRequest, NextResponse } from "next/server";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { existsSync } from "node:fs";
import { readFile, unlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import ffmpegStaticImport from "ffmpeg-static";
import {
  generateSmartVietnameseVoice,
  type MarketallVoiceProvider,
} from "@/lib/audio/vibi";

const execFileAsync = promisify(execFile);

const REMIX_CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Allow-Private-Network": "true",
  "Access-Control-Expose-Headers":
    "X-Voice-Status, X-Remix-Duration, X-Remix-Segments",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: REMIX_CORS_HEADERS });
}

function resolveFfmpegBin(): string | null {
  const candidates = [
    typeof ffmpegStaticImport === "string" ? ffmpegStaticImport : null,
    path.join(process.cwd(), "node_modules", "ffmpeg-static", "ffmpeg"),
    path.join(
      process.cwd(),
      "node_modules",
      ".pnpm",
      "ffmpeg-static@5.3.0",
      "node_modules",
      "ffmpeg-static",
      "ffmpeg"
    ),
  ].filter(Boolean) as string[];
  for (const c of candidates) {
    if (existsSync(c)) return c;
  }
  return null;
}

async function probeDurationSec(
  ffmpegBin: string,
  filePath: string
): Promise<number | null> {
  try {
    await execFileAsync(ffmpegBin, ["-i", filePath], { timeout: 10_000 });
    return null;
  } catch (err: unknown) {
    const stderr = String((err as { stderr?: string })?.stderr || "");
    const match = stderr.match(/Duration:\s*(\d{2}):(\d{2}):(\d{2}\.\d+)/);
    if (!match) return null;
    return (
      Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3])
    );
  }
}

interface CutSegment {
  inputIdx: number;
  startSec: number;
  endSec: number;
}

function buildRemixCutPlan(
  durations: number[],
  targetDurationSec: number,
  speed: number,
  interleave: boolean
): CutSegment[] {
  // Source seconds needed to hit targetDurationSec after speed-up
  const neededSourceSec = targetDurationSec * speed;
  const segments: CutSegment[] = [];

  if (durations.length === 1 || !interleave) {
    let remaining = neededSourceSec;
    for (let i = 0; i < durations.length && remaining > 0.4; i++) {
      const dur = Math.max(1, durations[i]);
      const take = Math.min(dur, remaining);
      segments.push({ inputIdx: i, startSec: 0, endSec: take });
      remaining -= take;
    }
    return segments;
  }

  // Interleave 2.8s highlight cuts across clips to break original visual continuity
  const cutLen = 2.8;
  const cursors = durations.map(() => 0);
  let accumulated = 0;
  let round = 0;
  while (accumulated < neededSourceSec && round < 20) {
    let progressed = false;
    for (let i = 0; i < durations.length; i++) {
      if (accumulated >= neededSourceSec) break;
      const dur = durations[i];
      const start = cursors[i];
      if (start + 0.6 >= dur) continue;
      const take = Math.min(cutLen, dur - start, neededSourceSec - accumulated);
      if (take < 0.6) continue;
      segments.push({
        inputIdx: i,
        startSec: Number(start.toFixed(2)),
        endSec: Number((start + take).toFixed(2)),
      });
      cursors[i] = start + take;
      accumulated += take;
      progressed = true;
    }
    if (!progressed) break;
    round++;
  }

  return segments.length > 0
    ? segments
    : [{ inputIdx: 0, startSec: 0, endSec: Math.min(durations[0], neededSourceSec) }];
}

export async function POST(req: NextRequest) {
  const ffmpegBin = resolveFfmpegBin();
  if (!ffmpegBin) {
    return NextResponse.json(
      { error: "Chưa tìm thấy binary ffmpeg trên máy để xào video." },
      { status: 500 }
    );
  }

  const tempFiles: string[] = [];
  try {
    const form = await req.formData();
    const uploaded = form
      .getAll("files")
      .filter((f): f is File => f instanceof File && f.size > 500)
      .slice(0, 4);

    if (uploaded.length === 0) {
      return NextResponse.json(
        { error: "Vui lòng tải lên ít nhất 1 video MP4/MOV gốc để xào." },
        { status: 400 }
      );
    }

    const cropTop = Math.max(0, Math.min(25, Number(form.get("cropTop") ?? 8)));
    const cropBottom = Math.max(
      0,
      Math.min(30, Number(form.get("cropBottom") ?? 12))
    );
    const zoomPercent = Math.max(
      100,
      Math.min(125, Number(form.get("zoomPercent") ?? 108))
    );
    const speed = Math.max(
      1.0,
      Math.min(1.25, Number(form.get("speed") ?? 1.06))
    );
    const mirror = form.get("mirror") === "true";
    const colorTweak = form.get("colorTweak") !== "false";
    const interleave = form.get("interleave") !== "false";
    const targetDurationSec = Math.max(
      6,
      Math.min(45, Number(form.get("targetDurationSec") ?? 15))
    );
    const enableVoice = form.get("enableVoice") !== "false";
    const voiceScript = String(form.get("voiceScript") || "").trim();
    const voiceProvider: MarketallVoiceProvider =
      form.get("voiceProvider") === "google" ||
      form.get("voiceProvider") === "elevenlabs"
        ? (form.get("voiceProvider") as MarketallVoiceProvider)
        : "capcut";

    const id = crypto.randomUUID().slice(0, 8);
    const inputPaths: string[] = [];

    for (let i = 0; i < uploaded.length; i++) {
      const ext = uploaded[i].name.toLowerCase().endsWith(".mov")
        ? "mov"
        : uploaded[i].name.toLowerCase().endsWith(".webm")
          ? "webm"
          : "mp4";
      const p = path.join(os.tmpdir(), `mkt-remix-in-${id}-${i}.${ext}`);
      const buf = Buffer.from(await uploaded[i].arrayBuffer());
      await writeFile(p, buf);
      inputPaths.push(p);
      tempFiles.push(p);
    }

    // Probe durations + generate Vietnamese voiceover in parallel for speed!
    const durationsPromise = Promise.all(
      inputPaths.map(async (p) => (await probeDurationSec(ffmpegBin, p)) || 10)
    );

    const voicePromise: Promise<{
      buf: Buffer | null;
      status: string;
    }> =
      enableVoice && voiceScript
        ? generateSmartVietnameseVoice(voiceScript, {
            provider: voiceProvider,
            timeoutMs: 90_000,
            fallbackGoogle: true,
          })
            .then((r) => ({ buf: r.audio, status: `merged-${r.providerUsed}` }))
            .catch((e) => ({
              buf: null,
              status: `voice-error: ${e instanceof Error ? e.message : "unknown"}`,
            }))
        : Promise.resolve({ buf: null, status: "skipped" });

    const [durations, voiceResult] = await Promise.all([
      durationsPromise,
      voicePromise,
    ]);

    const segments = buildRemixCutPlan(
      durations,
      targetDurationSec,
      speed,
      interleave
    );

    // Step 1: Build clean remixed video track (720x1280 9:16, cropped, zoomed, speed-shifted, color-tweaked, muted original audio)
    const tmpVideoOnly = path.join(os.tmpdir(), `mkt-remix-vid-${id}.mp4`);
    tempFiles.push(tmpVideoOnly);

    const keepH = Math.max(0.45, 1 - (cropTop + cropBottom) / 100);
    const topRatio = cropTop / 100;
    const zoomW = Math.round((720 * zoomPercent) / 100);
    const zoomH = Math.round((1280 * zoomPercent) / 100);

    const baseVfParts: string[] = [];
    if (cropTop > 0 || cropBottom > 0) {
      baseVfParts.push(
        `crop=iw:trunc(ih*${keepH.toFixed(4)}/2)*2:0:trunc(ih*${topRatio.toFixed(4)}/2)*2`
      );
    }
    baseVfParts.push(
      `scale=${zoomW}:${zoomH}:force_original_aspect_ratio=increase`,
      `crop=720:1280`
    );
    if (mirror) baseVfParts.push("hflip");
    if (colorTweak) {
      baseVfParts.push("eq=contrast=1.04:saturation=1.08:brightness=0.015");
    }
    if (speed > 1.005) {
      baseVfParts.push(`setpts=PTS/${speed.toFixed(3)}`);
    }
    baseVfParts.push("fps=30", "format=yuv420p", "setsar=1");
    const baseVf = baseVfParts.join(",");

    const filterChains: string[] = [];
    const concatInputs: string[] = [];
    segments.forEach((seg, idx) => {
      filterChains.push(
        `[${seg.inputIdx}:v]trim=start=${seg.startSec}:end=${seg.endSec},setpts=PTS-STARTPTS,${baseVf}[v${idx}]`
      );
      concatInputs.push(`[v${idx}]`);
    });
    filterChains.push(
      `${concatInputs.join("")}concat=n=${segments.length}:v=1:a=0[vout]`
    );

    const videoArgs: string[] = ["-v", "error", "-y"];
    for (const p of inputPaths) {
      videoArgs.push("-i", p);
    }
    videoArgs.push(
      "-filter_complex",
      filterChains.join(";"),
      "-map",
      "[vout]",
      "-an",
      "-c:v",
      "libx264",
      "-crf",
      "20",
      "-preset",
      "fast",
      "-pix_fmt",
      "yuv420p",
      "-movflags",
      "+faststart",
      tmpVideoOnly
    );

    await execFileAsync(ffmpegBin, videoArgs, {
      timeout: 90_000,
      maxBuffer: 512 * 1024,
    });

    const finalVideoDur =
      (await probeDurationSec(ffmpegBin, tmpVideoOnly)) || targetDurationSec;

    // Step 2: Merge Vietnamese voiceover synced cleanly to finalVideoDur (if enabled)
    let outputPath = tmpVideoOnly;
    if (voiceResult.buf) {
      const tmpVoice = path.join(os.tmpdir(), `mkt-remix-vo-${id}.mp3`);
      const tmpFinal = path.join(os.tmpdir(), `mkt-remix-final-${id}.mp4`);
      tempFiles.push(tmpVoice, tmpFinal);
      await writeFile(tmpVoice, voiceResult.buf);

      const voiceDur = await probeDurationSec(ffmpegBin, tmpVoice);
      let audioFilter = "adelay=150|150,apad,volume=1.15";
      if (voiceDur && finalVideoDur) {
        const usable = Math.max(2, finalVideoDur - 0.25);
        if (voiceDur > usable) {
          const ratio = Math.min(1.75, Math.max(1.02, voiceDur / usable));
          audioFilter = `atempo=${ratio.toFixed(3)},apad,volume=1.15`;
        } else if (voiceDur < usable - 0.9) {
          const ratio = Math.max(
            0.86,
            Math.min(0.98, voiceDur / (usable - 0.25))
          );
          audioFilter = `adelay=150|150,atempo=${ratio.toFixed(3)},apad,volume=1.15`;
        }
      }

      await execFileAsync(
        ffmpegBin,
        [
          "-v",
          "error",
          "-y",
          "-i",
          tmpVideoOnly,
          "-i",
          tmpVoice,
          "-af",
          audioFilter,
          "-map",
          "0:v:0",
          "-map",
          "1:a:0",
          "-c:v",
          "copy",
          "-c:a",
          "aac",
          "-b:a",
          "192k",
          "-shortest",
          "-movflags",
          "+faststart",
          tmpFinal,
        ],
        { timeout: 45_000, maxBuffer: 256 * 1024 }
      );
      outputPath = tmpFinal;
    }

    const outBuf = await readFile(outputPath);
    return new NextResponse(new Uint8Array(outBuf), {
      status: 200,
      headers: {
        ...REMIX_CORS_HEADERS,
        "Content-Type": "video/mp4",
        "Cache-Control": "no-store",
        "X-Voice-Status": encodeURIComponent(voiceResult.status.slice(0, 160)),
        "X-Remix-Duration": String(Math.round(finalVideoDur)),
        "X-Remix-Segments": String(segments.length),
      },
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Lỗi xử lý FFmpeg khi xào video.",
      },
      { status: 500, headers: REMIX_CORS_HEADERS }
    );
  } finally {
    await Promise.all(tempFiles.map((f) => unlink(f).catch(() => {})));
  }
}

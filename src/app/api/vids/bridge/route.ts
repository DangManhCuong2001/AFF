import { NextRequest, NextResponse } from "next/server";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { existsSync } from "node:fs";
import { readFile, unlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import ffmpegStaticImport from "ffmpeg-static";
import { expandPromptForLongDuration } from "@/lib/video/veo-long-duration";
import {
  generateSmartVietnameseVoice,
  type MarketallVoiceProvider,
} from "@/lib/audio/vibi";
import { store } from "@/lib/db/store";
import {
  fashionBottomMargin,
  fashionCropPercent,
} from "@/lib/video/fashion-framing";

const execFileAsync = promisify(execFile);
const LOCAL_BRIDGE = "http://127.0.0.1:4317";
const ALLOWED_CROPS = new Set([0, 8, 12, 16, 20]);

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
      "ffmpeg",
    ),
  ].filter(Boolean) as string[];

  for (const c of candidates) {
    if (existsSync(c)) return c;
  }
  return null;
}

async function probeMediaInfo(
  ffmpegBin: string,
  filePath: string,
): Promise<{ durationSec: number | null; hasAudio: boolean }> {
  try {
    await execFileAsync(ffmpegBin, ["-i", filePath], { timeout: 10_000 });
    return { durationSec: null, hasAudio: false };
  } catch (err: unknown) {
    const stderr = String((err as { stderr?: string })?.stderr || "");
    const match = stderr.match(/Duration:\s*(\d{2}):(\d{2}):(\d{2}\.\d+)/);
    const durationSec = match
      ? Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3])
      : null;
    const hasAudio = /Stream #\d+:\d+.*Audio:/i.test(stderr);
    return { durationSec, hasAudio };
  }
}

class FashionClipQualityError extends Error {}
class RepeatedFashionScenesError extends FashionClipQualityError {}

const SCENE_SAMPLE_FPS = 4;
const SCENE_SAMPLE_WIDTH = 64;
const SCENE_SAMPLE_HEIGHT = 112;
const SCENE_SAMPLE_BYTES = SCENE_SAMPLE_WIDTH * SCENE_SAMPLE_HEIGHT;

async function sampleFashionScene(
  ffmpegBin: string,
  filePath: string,
): Promise<Buffer> {
  const { stdout } = await execFileAsync(
    ffmpegBin,
    [
      "-v",
      "error",
      "-ss",
      "0.5",
      "-i",
      filePath,
      "-an",
      "-t",
      "7.3",
      "-vf",
      `fps=${SCENE_SAMPLE_FPS},crop=iw*0.66:ih*0.72:(iw-ow)/2:ih*0.12,scale=${SCENE_SAMPLE_WIDTH}:${SCENE_SAMPLE_HEIGHT}:flags=area,format=gray`,
      "-f",
      "rawvideo",
      "pipe:1",
    ],
    { encoding: "buffer", timeout: 15_000, maxBuffer: 512 * 1024 },
  );
  return stdout;
}

function scenesRepeat(a: Buffer, b: Buffer): boolean {
  const framesA = Math.floor(a.length / SCENE_SAMPLE_BYTES);
  const framesB = Math.floor(b.length / SCENE_SAMPLE_BYTES);

  // Allow a timing offset of up to 1.5 s, but require three consecutive seconds
  // of close frames. A matching pose or shared background alone is not enough.
  for (let offset = -6; offset <= 6; offset++) {
    let consecutiveMatches = 0;
    for (
      let i = Math.max(0, -offset);
      i < Math.min(framesA, framesB - offset);
      i++
    ) {
      const startA = i * SCENE_SAMPLE_BYTES;
      const startB = (i + offset) * SCENE_SAMPLE_BYTES;
      let difference = 0;
      for (let pixel = 0; pixel < SCENE_SAMPLE_BYTES; pixel++) {
        difference += Math.abs(a[startA + pixel] - b[startB + pixel]);
      }
      consecutiveMatches =
        difference <= 5 * SCENE_SAMPLE_BYTES ? consecutiveMatches + 1 : 0;
      if (consecutiveMatches >= 3 * SCENE_SAMPLE_FPS) return true;
    }
  }
  return false;
}

async function checkFashionClip(
  ffmpegBin: string,
  filePath: string,
  scene: number,
  durationSec: number | null,
) {
  if (!durationSec || durationSec < 6) {
    throw new FashionClipQualityError(
      `Cảnh ${scene} bị thiếu thời lượng. Hãy tạo lại video.`,
    );
  }
  const { stderr } = await execFileAsync(
    ffmpegBin,
    [
      "-hide_banner",
      "-nostats",
      "-i",
      filePath,
      "-map",
      "0:v:0",
      "-an",
      "-vf",
      "fps=6,scale=180:-2,blackdetect=d=0.75:pix_th=0.08,freezedetect=n=-55dB:d=2.5",
      "-f",
      "null",
      "-",
    ],
    { timeout: 20_000, maxBuffer: 256 * 1024 },
  );
  const openingFreeze = [...stderr.matchAll(/freeze_start:\s*([\d.]+)/g)].some(
    (match) => Number(match[1]) <= 1,
  );
  if (openingFreeze || /black_start:/.test(stderr)) {
    throw new FashionClipQualityError(
      openingFreeze
        ? `Cảnh ${scene} dùng khung hình đứng quá lâu ở đầu clip. Hãy tạo lại video.`
        : `Cảnh ${scene} có đoạn hình đen kéo dài. Hãy tạo lại video.`,
    );
  }
}

function formatAssTime(sec: number): string {
  const s = Math.max(0, sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  const whole = Math.floor(rem);
  const cs = Math.min(99, Math.floor((rem - whole) * 100));
  return `${h}:${String(m).padStart(2, "0")}:${String(whole).padStart(2, "0")}.${String(cs).padStart(2, "0")}`;
}

function escapeAssText(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/\{/g, "(")
    .replace(/\}/g, ")")
    .replace(/\r?\n/g, "\\N");
}

function buildDouyinAssSubtitles(params: {
  narration: string;
  audioStartSec: number;
  actualSpokenDurSec: number;
}): string {
  const cleaned = params.narration.replace(/\s+/g, " ").trim();
  if (!cleaned) return "";

  const rawParts = cleaned
    .split(/(?<=[.!?,;…])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const lines: string[] = [];
  for (const part of rawParts) {
    const words = part.split(/\s+/);
    if (words.length <= 7) {
      lines.push(part);
    } else {
      for (let i = 0; i < words.length; i += 6) {
        lines.push(words.slice(i, i + 6).join(" "));
      }
    }
  }
  if (lines.length === 0) return "";

  const weights = lines.map((l) => {
    const base = Math.max(4, l.replace(/\s+/g, "").length);
    const pauseBonus = /[.!?…]$/.test(l) ? 6.0 : /[,;:]$/.test(l) ? 2.8 : 0.8;
    return base + pauseBonus;
  });
  const totalWeight = weights.reduce((s, w) => s + w, 0);
  const usable = Math.max(1.5, params.actualSpokenDurSec);
  let cursor = Math.max(0, params.audioStartSec);

  const events = lines
    .map((text, idx) => {
      const dur = Math.max(0.5, (weights[idx] / totalWeight) * usable);
      const st = cursor;
      const en = cursor + dur;
      cursor = en;
      return `Dialogue: 0,${formatAssTime(st)},${formatAssTime(en)},Default,,0,0,0,,${escapeAssText(text)}`;
    })
    .join("\n");

  // Clean subtle Douyin-style subtitle (crisp white, thin dark outline, unobtrusive bottom position)
  return `[Script Info]
ScriptType: v4.00+
PlayResX: 720
PlayResY: 1280
WrapStyle: 1
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,Arial,30,&H00FFFFFF,&H0000FFFF,&H00101018,&H70000000,-1,0,0,0,100,100,0,0,1,2.8,1.2,2,48,48,185,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
${events}
`;
}

function buildFashionHookAss(rawText: string): string {
  const cleaned = rawText
    .replace(/https?:\/\/\S+/gi, "")
    .replace(/#[^\s#]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return "";

  const words = cleaned.split(/\s+/).slice(0, 12);
  let display = words.join(" ");
  if (words.length > 6) {
    const mid = Math.ceil(words.length / 2);
    display = `${words.slice(0, mid).join(" ")}\\N${words.slice(mid).join(" ")}`;
  }

  return `[Script Info]
ScriptType: v4.00+
PlayResX: 720
PlayResY: 1280
WrapStyle: 1
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Hook,Arial,34,&H00FFFFFF,&H0000FFFF,&H00121218,&H64000000,-1,0,0,0,100,100,0.4,0,1,3.2,1.6,2,54,54,235,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Dialogue: 0,0:00:00.15,0:00:03.50,Hook,,0,0,0,,{\\fad(200,350)}${escapeAssText(display).replace(/\\\\N/g, "\\N")}
`;
}

async function resolveBgmTrackPath(
  bgmChoice: string,
): Promise<{ path: string | null; name: string }> {
  if (!bgmChoice || bgmChoice === "none") return { path: null, name: "" };
  const bgmDir = path.join(process.cwd(), "public", "bgm");
  if (!existsSync(bgmDir)) return { path: null, name: "" };
  const { readdir } = await import("node:fs/promises");
  const tracks = (await readdir(bgmDir))
    .filter(
      (f) => /\.(mp3|m4a|mp4|wav|aac|ogg)$/i.test(f) && !f.startsWith("."),
    )
    .sort();
  if (tracks.length === 0) return { path: null, name: "" };
  const picked =
    bgmChoice !== "auto" && tracks.includes(bgmChoice)
      ? bgmChoice
      : tracks[Math.floor(Math.random() * tracks.length)];
  return { path: path.join(bgmDir, picked), name: picked };
}

async function processFinalVideo(params: {
  inputBuffers: Buffer[];
  bottomPercent: number;
  voiceBuffer?: Buffer | null;
  bgmPath?: string | null;
  subtitleText?: string;
  stripSourceAudio?: boolean;
  checkFashionQuality?: boolean;
}): Promise<Buffer> {
  const { inputBuffers, bottomPercent, voiceBuffer, bgmPath, subtitleText } =
    params;
  if (inputBuffers.length === 0)
    throw new Error("Không có clip video đầu vào.");
  if (
    inputBuffers.length === 1 &&
    bottomPercent <= 0 &&
    !voiceBuffer &&
    !bgmPath &&
    !params.stripSourceAudio &&
    !params.checkFashionQuality &&
    !subtitleText?.trim()
  ) {
    return inputBuffers[0];
  }

  const ffmpegBin = resolveFfmpegBin();
  if (!ffmpegBin) {
    throw new Error(
      "Không tìm thấy binary ffmpeg để ghép video / nhạc / giọng đọc.",
    );
  }

  const id = crypto.randomUUID();
  const tempFiles: string[] = [];
  const tmpOut = path.join(os.tmpdir(), `mkt-out-${id}.mp4`);
  tempFiles.push(tmpOut);

  try {
    if (
      params.checkFashionQuality &&
      inputBuffers.length === 2 &&
      inputBuffers[0].equals(inputBuffers[1])
    ) {
      throw new RepeatedFashionScenesError(
        "Hai cảnh đang lặp lại cùng một đoạn hình.",
      );
    }
    const clipPaths: string[] = [];
    let totalVideoDur = 0;
    for (let i = 0; i < inputBuffers.length; i++) {
      const p = path.join(os.tmpdir(), `mkt-in-${id}-${i}.mp4`);
      await writeFile(p, inputBuffers[i]);
      tempFiles.push(p);
      clipPaths.push(p);
      const info = await probeMediaInfo(ffmpegBin, p);
      if (params.checkFashionQuality) {
        await checkFashionClip(ffmpegBin, p, i + 1, info.durationSec);
      }
      totalVideoDur += info.durationSec || 8;
    }
    if (params.checkFashionQuality && clipPaths.length === 2) {
      const [first, second] = await Promise.all(
        clipPaths.map((clip) => sampleFashionScene(ffmpegBin, clip)),
      );
      if (scenesRepeat(first, second)) {
        throw new RepeatedFashionScenesError(
          "Hai cảnh đang lặp lại cùng một đoạn hình.",
        );
      }
    }
    if (clipPaths.length === 1)
      totalVideoDur = Math.max(4, totalVideoDur - 0.4);
    if (clipPaths.length === 2)
      totalVideoDur = params.checkFashionQuality ? 14.35 : 14.6;

    let tmpVoiceWav: string | null = null;
    let voiceDur = 0;
    if (voiceBuffer) {
      const tmpVoiceMp3 = path.join(os.tmpdir(), `mkt-voice-${id}.mp3`);
      tmpVoiceWav = path.join(os.tmpdir(), `mkt-voice-${id}.wav`);
      tempFiles.push(tmpVoiceMp3, tmpVoiceWav);
      await writeFile(tmpVoiceMp3, voiceBuffer);
      await execFileAsync(
        ffmpegBin,
        [
          "-v",
          "error",
          "-y",
          "-i",
          tmpVoiceMp3,
          "-ar",
          "44100",
          "-ac",
          "2",
          "-c:a",
          "pcm_s16le",
          tmpVoiceWav,
        ],
        { timeout: 20_000 },
      );
      const wavBuf = await readFile(tmpVoiceWav);
      voiceDur = Math.max(0, (wavBuf.length - 44) / 176400);
    }

    let audioStartSec = 0.2;
    let appliedTempo = 1.0;
    let voiceAudioFilter = "adelay=200|200,apad,volume=1.18";
    if (voiceDur > 0 && totalVideoDur > 0) {
      const usable = Math.max(2, totalVideoDur - 0.3);
      if (voiceDur > usable) {
        appliedTempo = Math.min(1.55, Math.max(1.02, voiceDur / usable));
        audioStartSec = 0.0;
        voiceAudioFilter = `atempo=${appliedTempo.toFixed(3)},apad,volume=1.18`;
      } else if (voiceDur < usable - 0.8) {
        appliedTempo = Math.max(
          0.86,
          Math.min(0.98, voiceDur / (usable - 0.2)),
        );
        audioStartSec = 0.2;
        voiceAudioFilter = `adelay=200|200,atempo=${appliedTempo.toFixed(3)},apad,volume=1.18`;
      }
    }
    const actualSpokenDurSec =
      voiceDur > 0
        ? Math.min(totalVideoDur - audioStartSec, voiceDur / appliedTempo)
        : Math.max(2, totalVideoDur - audioStartSec);

    let tmpAss: string | null = null;
    if (subtitleText && subtitleText.trim()) {
      const assContent =
        params.checkFashionQuality && !voiceBuffer
          ? buildFashionHookAss(subtitleText)
          : buildDouyinAssSubtitles({
              narration: subtitleText,
              audioStartSec,
              actualSpokenDurSec,
            });
      if (assContent) {
        tmpAss = path.join(os.tmpdir(), `mkt-sub-${id}.ass`);
        tempFiles.push(tmpAss);
        await writeFile(tmpAss, assContent, "utf8");
      }
    }

    const args: string[] = ["-v", "error", "-y"];
    for (const cp of clipPaths) {
      args.push("-i", cp);
    }
    let nextIdx = clipPaths.length;
    const voiceIdx = tmpVoiceWav ? nextIdx++ : -1;
    if (tmpVoiceWav) args.push("-i", tmpVoiceWav);
    const bgmIdx = bgmPath ? nextIdx++ : -1;
    if (bgmPath) args.push("-stream_loop", "-1", "-i", bgmPath);
    const cropExpr =
      bottomPercent > 0
        ? `crop=iw:trunc(ih*${(1 - bottomPercent / 100).toFixed(4)}/2)*2:0:0,`
        : "";
    const normExpr = params.checkFashionQuality
      ? `${cropExpr}crop='trunc(min(iw,ih*9/16)/2)*2':'trunc(min(ih,iw*16/9)/2)*2',scale=1080:1920:flags=lanczos+accurate_rnd+full_chroma_int,unsharp=3:3:0.35:3:3:0.0,fps=30,format=yuv420p,setsar=1`
      : `${cropExpr}scale=1080:1920:flags=lanczos:force_original_aspect_ratio=increase,crop=1080:1920,unsharp=5:5:0.45:5:5:0.0,fps=30,format=yuv420p,setsar=1`;
    const fashionShot0Expr = `${cropExpr}crop='trunc(min(iw,ih*9/16)/2)*2':'trunc(min(ih,iw*16/9)/2)*2',scale=1116:1984:flags=lanczos+accurate_rnd+full_chroma_int,crop=1080:1920:'(iw-1080)/2':'max(0,min(ih-1920,(ih-1920)*(1-t/7.5)))',unsharp=3:3:0.35:3:3:0.0,fps=30,format=yuv420p,setsar=1`;

    const filterParts: string[] = [];
    if (clipPaths.length === 1) {
      // Trim 0.4s static first frames so the video opens immediately with motion at 00:00
      filterParts.push(
        `[0:v]trim=start=0.4,setpts=PTS-STARTPTS,${params.checkFashionQuality ? fashionShot0Expr : normExpr}[vbase]`,
      );
    } else if (clipPaths.length === 2) {
      // Clean 2-angle fashion lookbook stitch (Clip 1 Full-body -> smooth crossfade -> Clip 2 Close-up)
      // Trim 0.5s static opening frames of each clip so both shots start in motion
      if (params.checkFashionQuality) {
        filterParts.push(
          `[0:v]trim=start=0.5:end=7.8,setpts=PTS-STARTPTS,${fashionShot0Expr}[s0]`,
          `[1:v]trim=start=0.5:end=7.8,setpts=PTS-STARTPTS,${normExpr}[s1]`,
          `[s0][s1]xfade=transition=fade:duration=0.25:offset=7.05,format=yuv420p[vbase]`,
        );
      } else {
        filterParts.push(
          `[0:v]trim=start=0.5:end=7.8,setpts=PTS-STARTPTS,${normExpr}[s0]`,
          `[1:v]trim=start=0.5:end=7.8,setpts=PTS-STARTPTS,${normExpr}[s1]`,
          `[s0][s1]concat=n=2:v=1:a=0[vbase]`,
        );
      }
    } else {
      const concatIn: string[] = [];
      for (let i = 0; i < clipPaths.length; i++) {
        filterParts.push(`[${i}:v]${normExpr}[vc${i}]`);
        concatIn.push(`[vc${i}]`);
      }
      filterParts.push(
        `${concatIn.join("")}concat=n=${clipPaths.length}:v=1:a=0[vbase]`,
      );
    }

    let videoOut = "[vbase]";
    if (tmpAss) {
      const escapedAss = tmpAss.replace(/\\/g, "/").replace(/:/g, "\\:");
      filterParts.push(`${videoOut}ass='${escapedAss}'[vsub]`);
      videoOut = "[vsub]";
    }

    let audioOut: string | null = null;
    const fadeOutStart = Math.max(0.5, totalVideoDur - 1.4).toFixed(2);
    if (voiceIdx >= 0 && bgmIdx >= 0) {
      filterParts.push(`[${voiceIdx}:a]${voiceAudioFilter}[avoice]`);
      filterParts.push(
        `[${bgmIdx}:a]atrim=0:${totalVideoDur.toFixed(2)},asetpts=PTS-STARTPTS,volume=0.14,afade=t=in:st=0:d=0.5,afade=t=out:st=${fadeOutStart}:d=1.3[abgm]`,
      );
      filterParts.push(
        `[avoice][abgm]amix=inputs=2:duration=first:dropout_transition=0:normalize=0[afinal]`,
      );
      audioOut = "[afinal]";
    } else if (voiceIdx >= 0) {
      filterParts.push(`[${voiceIdx}:a]${voiceAudioFilter}[afinal]`);
      audioOut = "[afinal]";
    } else if (bgmIdx >= 0) {
      filterParts.push(
        `[${bgmIdx}:a]atrim=0:${totalVideoDur.toFixed(2)},asetpts=PTS-STARTPTS,volume=0.65,afade=t=in:st=0:d=0.4,afade=t=out:st=${fadeOutStart}:d=1.3[afinal]`,
      );
      audioOut = "[afinal]";
    }

    args.push(
      "-t",
      totalVideoDur.toFixed(2),
      "-filter_complex",
      filterParts.join(";"),
      "-map",
      videoOut,
    );
    if (audioOut) {
      args.push("-map", audioOut, "-c:a", "aac", "-b:a", "192k");
    } else if (params.stripSourceAudio) {
      args.push("-an");
    } else {
      args.push("-map", "0:a?", "-c:a", "aac", "-b:a", "128k");
    }

    args.push(
      "-map_metadata",
      "-1",
      "-c:v",
      "libx264",
      "-profile:v",
      "high",
      "-level",
      "4.2",
      "-crf",
      params.checkFashionQuality ? "16" : "18",
      "-preset",
      params.checkFashionQuality ? "medium" : "fast",
      ...(params.checkFashionQuality
        ? ["-maxrate", "12M", "-bufsize", "24M"]
        : []),
      "-pix_fmt",
      "yuv420p",
      "-colorspace",
      "bt709",
      "-color_primaries",
      "bt709",
      "-color_trc",
      "bt709",
      "-movflags",
      "+faststart",
      tmpOut,
    );

    await execFileAsync(ffmpegBin, args, {
      timeout: 90_000,
      maxBuffer: 512 * 1024,
    });
    return await readFile(tmpOut);
  } finally {
    await Promise.all(tempFiles.map((f) => unlink(f).catch(() => {})));
  }
}

async function resolveBridgeToken(headerToken: string): Promise<string> {
  if (/^[a-f0-9]{64}$/.test(headerToken)) return headerToken;
  try {
    const fileToken = (
      await readFile(
        path.join(process.cwd(), ".data", "vids-bridge-token.txt"),
        "utf8",
      )
    ).trim();
    if (/^[a-f0-9]{64}$/.test(fileToken)) return fileToken;
  } catch {}
  if (
    process.env.AFF_VIDS_SESSION_TOKEN &&
    /^[a-f0-9]{64}$/.test(process.env.AFF_VIDS_SESSION_TOKEN)
  ) {
    return process.env.AFF_VIDS_SESSION_TOKEN;
  }
  return "";
}

async function callBridge(
  rawToken: string,
  route: string,
  body?: unknown,
): Promise<Response> {
  const token = await resolveBridgeToken(rawToken);
  if (!/^[a-f0-9]{64}$/.test(token)) {
    throw new Error("LOCAL_BRIDGE_UNAVAILABLE");
  }
  try {
    return await fetch(`${LOCAL_BRIDGE}${route}`, {
      method: body ? "POST" : "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(15_000),
      cache: "no-store",
    });
  } catch {
    throw new Error("LOCAL_BRIDGE_UNAVAILABLE");
  }
}

async function loadInlineImageForVision(params: {
  imageDataUrl?: string | null;
  imageUrl?: string | null;
}): Promise<{ mimeType: string; data: string } | null> {
  if (params.imageDataUrl && params.imageDataUrl.startsWith("data:image/")) {
    const match = params.imageDataUrl.match(
      /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/,
    );
    if (match) return { mimeType: match[1], data: match[2] };
  }
  if (params.imageUrl && /^https?:\/\//i.test(params.imageUrl)) {
    try {
      const res = await fetch(params.imageUrl, {
        headers: {
          "User-Agent": "Mozilla/5.0",
          Accept: "image/*,*/*;q=0.8",
        },
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) return null;
      const mimeType = (res.headers.get("content-type") || "image/jpeg").split(
        ";",
      )[0];
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length > 5_000_000) return null;
      return { mimeType, data: buf.toString("base64") };
    } catch {
      return null;
    }
  }
  return null;
}

async function buildMotionPrompt(
  productId: string,
  durationSec: number,
  storyMode: "realistic_cut" | "single_stage" = "realistic_cut",
  imageInput?: {
    imageDataUrl?: string | null;
    imageUrl?: string | null;
    imageUrls?: string[];
    imageDataUrls?: string[];
  },
  noHands: boolean | "auto" = "auto",
): Promise<{
  prompt: string;
  secondPrompt: string;
  voiceScript: string;
  provider: string;
  usedVision: boolean;
}> {
  const products = await store.listProducts();
  const product = products.find((p) => p.id === productId);
  const name = product?.name || "sản phẩm này";
  const desc = product?.description || "";
  const usp = (product?.usp || []).join("; ");
  const priceText =
    product && product.price > 0
      ? `chỉ ${product.price.toLocaleString("vi-VN")} đồng`
      : "giá cực kỳ hợp lý";

  const fallbackVoice =
    durationSec >= 12
      ? `Ai đang tìm ${name} gọn đẹp dùng hằng ngày trong nhà thì nhất định phải xem em này nha. Thiết kế nhìn sang, hoàn thiện chắc chắn, thao tác cực kỳ đơn giản ai cũng dùng được ngay. ${product?.usp?.[0] || "Công năng thông minh, tiết kiệm thời gian mà lại bền bỉ"}. Mức giá hiện ${priceText}, bảo hành đầy đủ nên mua dùng cực kỳ yên tâm. Ai đang cần nâng cấp căn bếp thì bấm đặt ngay kẻo hết ưu đãi nhé!`
      : `Review nhanh ${name} mình mới rinh về nè! ${product?.usp?.[0] || "Thiết kế gọn đẹp, dùng siêu tiện lợi luôn"}. Giá chỉ ${priceText} mà chất lượng quá ưng, ai cần cứ chốt ngay nha!`;

  const imgCount = Math.max(
    1,
    (imageInput?.imageDataUrls?.length || 0) +
      (imageInput?.imageUrls?.length || 0) ||
      (imageInput?.imageDataUrl || imageInput?.imageUrl ? 1 : 1),
  );
  const imgPhrase = imgCount > 1 ? `${imgCount} images` : "the provided image";

  const baseTemplatePrefix = `Create a lively, realistic vertical video (9:16 aspect ratio) using ${imgPhrase} to showcase the product in a bright, natural-daylight modern home setting that matches how the product is actually used. Leave 20% of the space at the bottom of the frame empty. Keep the camera mostly front-facing (maximum 10-degree gentle shift so the product shape, lettering, and details NEVER morph). Use clean visuals free of any watermarks, text overlays, or duplicate overlapping items.`;

  const fallback8s = `${baseTemplatePrefix} The product is ${name}${usp ? `, equipped with ${usp}` : ""}.`;
  const fallbackSecond = `Create a vertical video (9:16 aspect ratio) using ${imgPhrase} showing a dynamic handheld walk-in dolly shot in a bright modern home room that naturally fits ${name}, revealing the product cleanly in everyday life with warm natural daylight, no people, no hands, no watermarks or text.`;

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return {
      prompt: fallback8s,
      secondPrompt: fallbackSecond,
      voiceScript: fallbackVoice,
      provider: "default",
      usedVision: false,
    };
  }

  const visionTargets: {
    imageDataUrl?: string | null;
    imageUrl?: string | null;
  }[] = [];
  if (
    Array.isArray(imageInput?.imageDataUrls) &&
    imageInput.imageDataUrls.length > 0
  ) {
    for (const d of imageInput.imageDataUrls.slice(0, 3)) {
      visionTargets.push({ imageDataUrl: d });
    }
  }
  if (Array.isArray(imageInput?.imageUrls) && imageInput.imageUrls.length > 0) {
    for (const u of imageInput.imageUrls.slice(0, 3 - visionTargets.length)) {
      visionTargets.push({ imageUrl: u });
    }
  }
  if (visionTargets.length === 0) {
    visionTargets.push({
      imageDataUrl: imageInput?.imageDataUrl,
      imageUrl: imageInput?.imageUrl || product?.images?.[0] || null,
    });
  }

  const inlineImages = (
    await Promise.all(visionTargets.map((t) => loadInlineImageForVision(t)))
  ).filter(Boolean) as { mimeType: string; data: string }[];

  const targetWords =
    durationSec >= 12
      ? "60-72 từ (đọc tốc độ tự nhiên ~4.5 từ/giây, đủ kín hết toàn bộ 15 giây video không bị khoảng trống cuối)"
      : "32-38 từ (đọc tốc độ tự nhiên ~4.5 từ/giây, đủ kín hết toàn bộ 8 giây video không bị khoảng trống cuối)";

  const promptReq = `${inlineImages.length > 0 ? `FIRST, carefully inspect the ${inlineImages.length} attached REAL product reference photo(s) (exact shape, colors, materials, size, whether it is already mounted on a wall or sitting on a surface, and all visible parts). Only describe traits actually visible or stated in the product info.\n\n` : ""}You are a top Douyin / TikTok Shop product video director (aesthetic style: crisp bright natural daylight inside a real modern home, intimate POV close-ups, authentic lifestyle context, clean visuals with zero studio cheesiness).

Generate THREE things for this specific product:
1) "prompt" (Clip 1 — 8s Hook & Real Detail Interaction):
   - Plain English, NO bullet lists, NO ALL-CAPS headers.
   - Start with: "Create a lively, realistic vertical video (9:16 aspect ratio) using ${imgPhrase} to showcase the product in [EXACT real-life home location that fits this product, e.g. bright modern kitchen counter / sunlit study desk / cozy living room wall]. Leave 20% of the space at the bottom of the frame empty."
   - Describe the product accurately in 1–2 concise sentences starting with "The product is ..." (exact shape, color, materials, visible parts).
   - Pick ONE simple, physically logical human action (no face shown) that matches the EXACT state of the product in the reference photo:
     * If the item is ALREADY mounted/hanging on a wall in the photo: KEEP IT MOUNTED from frame 1! NEVER ask a hand to hang it up or hold any cord/loop (that spawns fake floating cords!). Instead, have one hand briefly enter from the side to gently straighten the side edge or softly tap a solid part so it sways naturally, then withdraw cleanly.
     * If the item is a tabletop/kitchen/tech product (pot, cutting board, mini trash can, charger, lamp, organizer...): describe ONE clean natural gesture matching its real function (e.g., gently lifting the lid, pressing the lid open, turning it slightly to show the finish, or placing it neatly on the surface).
     * Never tangle fingers in thin tassels/cords, never duplicate items, keep camera mostly front-facing (max 10-degree gentle shift) so lettering and shape NEVER morph, clean visuals free of watermarks or text.
2) "secondPrompt" (Clip 2 — 8s Lifestyle Context Walk-in Reveal):
   - Plain English, 9:16 vertical, using ${imgPhrase}, leave 20% bottom empty.
   - A dynamic handheld walk-in dolly shot moving smoothly across the product's REAL everyday home room (matching the product type: e.g., sunlit living room for decor, clean modern kitchen for cookware, tidy bright desk for gadgets) toward the product neatly in place, with warm natural daylight, subtle real depth/parallax, steady front-facing angle, NO people, NO hands, NO duplicate items, NO watermarks or text.
3) "voiceScript": A natural Vietnamese KOC review voiceover script (${targetWords}) — casual, honest friend-to-friend tone (NO stiff ad clichés), strictly matching the exact product shown in the photo(s), with a complete closing CTA sentence.

Product info:
- Name: ${name}
- Category: ${product?.category || ""}
- Price: ${priceText}
- Description: ${desc}
- Key features: ${usp}

Return STRICT VALID JSON: { "prompt": "...", "secondPrompt": "...", "voiceScript": "..." }`;

  const parts: Record<string, unknown>[] = [];
  for (const img of inlineImages) {
    parts.push({ inlineData: img });
  }
  parts.push({ text: promptReq });

  for (const model of [
    "gemini-flash-lite-latest",
    "gemini-3.5-flash-lite",
    "gemini-flash-latest",
  ]) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ role: "user", parts }],
            generationConfig: {
              responseMimeType: "application/json",
              temperature: 0.55,
            },
          }),
          signal: AbortSignal.timeout(18_000),
        },
      );
      const data = await res.json();
      if (!res.ok) continue;
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
      if (text) {
        const parsed = JSON.parse(text);
        if (parsed.prompt) {
          return {
            prompt: String(parsed.prompt).trim(),
            secondPrompt: parsed.secondPrompt
              ? String(parsed.secondPrompt).trim()
              : fallbackSecond,
            voiceScript: parsed.voiceScript
              ? String(parsed.voiceScript).trim()
              : fallbackVoice,
            provider:
              inlineImages.length > 0
                ? `gemini-vision ${inlineImages.length} ảnh (${model})`
                : `gemini (${model})`,
            usedVision: inlineImages.length > 0,
          };
        }
      }
    } catch {
      continue;
    }
  }

  return {
    prompt: fallback8s,
    secondPrompt: fallbackSecond,
    voiceScript: fallbackVoice,
    provider: "default",
    usedVision: false,
  };
}

/**
 * GET /api/vids/bridge?jobId=<id>&cropBottom=<0|8|12|16|20> — Streams completed (and optionally bottom-cropped) MP4 from local Google Vids Bridge
 */
export async function GET(req: NextRequest) {
  try {
    const jobId = req.nextUrl.searchParams.get("jobId") || "";
    const rawCrop = Number(req.nextUrl.searchParams.get("cropBottom") ?? "12");
    const cropBottom = ALLOWED_CROPS.has(rawCrop) ? rawCrop : 12;
    const token = req.headers.get("x-vids-pairing") || "";
    if (!jobId) {
      return NextResponse.json({ error: "MISSING_JOB_ID" }, { status: 400 });
    }
    const res = await callBridge(
      token,
      `/clips/${encodeURIComponent(jobId)}.mp4`,
    );
    if (!res.ok) {
      return NextResponse.json(
        { error: "CLIP_DOWNLOAD_FAILED" },
        { status: 502 },
      );
    }
    const rawBuf = Buffer.from(await res.arrayBuffer());
    const finalBuf =
      cropBottom > 0
        ? await processFinalVideo({
            inputBuffers: [rawBuf],
            bottomPercent: cropBottom,
          })
        : rawBuf;

    return new NextResponse(new Uint8Array(finalBuf), {
      status: 200,
      headers: {
        "Content-Type": "video/mp4",
        "Cache-Control": "no-store",
        "X-Crop-Bottom": String(cropBottom),
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "BRIDGE_ERROR" },
      { status: 400 },
    );
  }
}

/**
 * POST /api/vids/bridge — Actions: plan-motion | status | generate | poll
 */
const BRIDGE_CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, x-vids-pairing",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: BRIDGE_CORS });
}

export async function POST(req: NextRequest) {
  const res = await handleBridgePost(req);
  Object.entries(BRIDGE_CORS).forEach(([k, v]) => res.headers.set(k, v));
  return res;
}

async function handleBridgePost(req: NextRequest) {
  try {
    const body = await req.json();
    const token = req.headers.get("x-vids-pairing") || "";

    if (body.action === "plan-motion") {
      const durationSec = Number(body.durationSec) || 16;
      const storyMode =
        body.storyMode === "single_stage" ? "single_stage" : "realistic_cut";
      const noHands: boolean | "auto" =
        typeof body.noHands === "boolean" ? body.noHands : "auto";
      const base = await buildMotionPrompt(
        String(body.productId || ""),
        durationSec,
        storyMode,
        {
          imageUrl: body.imageUrl || null,
          imageDataUrl: body.imageDataUrl || null,
          imageUrls: Array.isArray(body.imageUrls) ? body.imageUrls : [],
          imageDataUrls: Array.isArray(body.imageDataUrls)
            ? body.imageDataUrls
            : [],
        },
        noHands,
      );
      return NextResponse.json({
        basePrompt: base.prompt,
        secondPrompt: base.secondPrompt,
        expandedPrompt: expandPromptForLongDuration(base.prompt, durationSec),
        voiceScript: base.voiceScript,
        durationSec,
        provider: base.provider,
        usedVision: base.usedVision,
        vibiConfigured: Boolean(process.env.VIBI_API_KEY?.trim()),
      });
    }

    if (body.action === "fashion-plan") {
      const productName =
        String(body.productName || "").trim() || "Bộ đồ thời trang";
      const stylePreset = String(body.stylePreset || "haul-room").trim();
      const durationSec = Number(body.durationSec) === 8 ? 8 : 16;
      const framing = fashionBottomMargin(
        fashionCropPercent(Number(body.cropBottom ?? 6)),
      );
      const isFramesMode = body.framesMode === true;
      const outfitImages: string[] = Array.isArray(body.outfitImages)
        ? body.outfitImages
            .filter(
              (x: unknown) =>
                typeof x === "string" && x.startsWith("data:image/"),
            )
            .slice(0, 2)
        : [];

      const settingMap: Record<string, string> = {
        "haul-room":
          "an ordinary, lived-in modern Asian apartment living room with plain matte off-white walls, a small wall hook rack, a casual brown fabric sofa with a throw pillow, ordinary light wood/tile floor, and flat neutral-cool everyday indoor window light (raw unedited iPhone tripod haul look—NO golden HDR glow, NO studio rim light, NO showroom perfection)",
        "cafe-sunlight":
          "a real everyday Korean-style neighborhood cafe with ordinary natural window daylight, slightly imperfect wooden table, blurred casual background, raw unedited iPhone camera white balance (NO golden cinematic grading)",
        "street-ootd":
          "an ordinary bright overcast city sidewalk with natural flat daylight, authentic everyday street background, raw handheld smartphone camera look (NO overly saturated HDR glow)",
        "mirror-minimal":
          "an ordinary lived-in apartment dressing corner with plain white walls, neutral curtains, natural cool-neutral window light, authentic everyday smartphone camera grain (NO studio polish)",
      };
      const settingDesc = settingMap[stylePreset] || settingMap["haul-room"];

      const apiKey = process.env.GEMINI_API_KEY?.trim();
      const reference = isFramesMode
        ? "Match the adult model, outfit, lighting and room in the supplied starting frame."
        : `Match the adult model in Image 1 and the exact outfit in Image 2. The setting is ${settingDesc}.`;
      const shared = `${reference} Preserve the reference garment's color, pattern, seams and closures. Vertical 9:16, natural indoor color and skin texture. No added graphics, QR codes, or lettering. ${framing}`;
      let garment = "";
      let detail = "";
      let voiceScript = productName.slice(0, 100);
      let usedVision = false;

      if (apiKey && outfitImages.length > 0) {
        const imageParts = outfitImages.flatMap((dataUrl) => {
          const match =
            /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(
              dataUrl,
            );
          return match
            ? [{ inlineData: { mimeType: match[1], data: match[2] } }]
            : [];
        });
        if (imageParts.length > 0) {
          try {
            const model =
              process.env.GEMINI_MODEL?.trim() || "gemini-flash-lite-latest";
            const res = await fetch(
              `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
              {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  contents: [
                    {
                      role: "user",
                      parts: [
                        {
                          text: `Describe the actual garment visible in the selected product image. Return JSON only with "garment" (short English description of clothing pieces, visible colors and pattern), "detail" (one short English noun phrase for a visible collar or front bodice detail, or empty), and "caption" (Vietnamese caption of at most 10 words describing a visible detail, or empty). Do not give directions, infer material, sizing or price, or copy text or logos from the image. Product name is identifying context only: ${productName.slice(0, 100)}.`,
                        },
                        ...imageParts,
                      ],
                    },
                  ],
                  generationConfig: {
                    responseMimeType: "application/json",
                    temperature: 0.2,
                  },
                }),
                signal: AbortSignal.timeout(12_000),
              },
            );
            if (res.ok) {
              const data = await res.json();
              const facts = JSON.parse(
                data.candidates?.[0]?.content?.parts?.[0]?.text || "{}",
              );
              const clean = (value: unknown, max: number) =>
                typeof value === "string"
                  ? value.replace(/\s+/g, " ").trim().slice(0, max)
                  : "";
              garment = clean(facts.garment, 140);
              detail = clean(facts.detail, 85);
              const caption = clean(facts.caption, 70);
              if (caption) voiceScript = caption;
              usedVision = Boolean(garment || detail || caption);
            }
          } catch {
            // The selected product and fixed shot plan are enough to render without vision.
          }
        }
      }

      const garmentCue = garment ? ` Visible garment: ${garment}.` : "";
      const prompt = `${shared}${garmentCue} Dynamic 8-second Douyin-style OOTD lookbook shot on a steady handheld smartphone camera with continuous natural motion (never static). 0-2.5s: she takes one relaxed step forward with a warm natural smile, showing the full silhouette from head to toe. 2.5-5.5s: she smoothly turns 3/4 to the side and shifts her posture to showcase the side drape, waist fit, and natural fabric flow. 5.5-8s: she turns back toward the camera and lightly smooths the hem/waist of the outfit with both hands. Keep continuous natural body and fabric motion throughout, no abrupt jump cuts.`;
      const secondPrompt = `${shared}${garmentCue} Dynamic 8-second close-up product showcase inspired by Douyin hands-on review videos, tightly framed on ${detail || "the neckline, shoulders, and upper bodice"} so the garment details fill the frame. 0-2.5s: she raises one hand naturally to lightly touch and adjust ${detail || "the collar and shoulder edge"} so viewers clearly see the fit and trim. 2.5-5.5s: she gently pinches and strokes the front fabric while turning her shoulders 25 degrees so natural room light reveals the real texture, softness, and drape. 5.5-8s: she relaxes her hand and tilts her head with a natural smile. Keep lively natural hand-on-fabric motion throughout (never frozen or static), do not zoom out to full body.`;

      return NextResponse.json({
        prompt,
        secondPrompt,
        voiceScript,
        durationSec,
        usedVision,
        vibiConfigured: Boolean(process.env.VIBI_API_KEY?.trim()),
      });
    }

    // Download 1 or 2 clips from Bridge + trim bottom edge + concat + BGM + Douyin subtitles + CapCut Vietnamese voiceover
    if (body.action === "finalize-clip") {
      const jobIds: string[] = Array.isArray(body.jobIds)
        ? body.jobIds
            .map((x: unknown) => String(x || "").trim())
            .filter(Boolean)
        : body.jobId
          ? [String(body.jobId).trim()]
          : [];
      const voiceScript = String(body.voiceScript || "").trim();
      const fashionMusicOnly = body.audioMode === "fashion-music-only";
      const fashionSilent = body.audioMode === "fashion-silent";
      const stripSourceAudio = fashionMusicOnly || fashionSilent;
      const rawCrop = Number(body.cropBottom ?? 6);
      const cropBottom = stripSourceAudio
        ? fashionCropPercent(rawCrop)
        : ALLOWED_CROPS.has(rawCrop)
          ? rawCrop
          : 12;
      const enableVoice = !stripSourceAudio && body.enableVoice !== false;
      const enableSubtitles = body.enableSubtitles === true;
      const bgmChoice = String(body.bgm || "none").trim();

      if (jobIds.length === 0) {
        return NextResponse.json({ error: "MISSING_JOB_ID" }, { status: 400 });
      }

      const bgmResolved = fashionSilent
        ? { path: null, name: "" }
        : await resolveBgmTrackPath(bgmChoice);
      if (fashionMusicOnly && !bgmResolved.path) {
        return NextResponse.json(
          { error: "Bản nhạc đã chọn không có trong kho nhạc Thời trang AI." },
          { status: 400 },
        );
      }

      const rawBuffers: Buffer[] = [];
      for (const jid of jobIds) {
        const clipRes = await callBridge(
          token,
          `/clips/${encodeURIComponent(jid)}.mp4`,
        );
        if (!clipRes.ok) {
          return NextResponse.json(
            { error: `CLIP_DOWNLOAD_FAILED (${jid})` },
            { status: 502 },
          );
        }
        rawBuffers.push(Buffer.from(await clipRes.arrayBuffer()));
      }

      let voiceBuf: Buffer | null = null;
      let voiceStatus = "skipped";
      const preGeneratedVoiceBase64 =
        typeof body.voiceAudioBase64 === "string"
          ? body.voiceAudioBase64.trim()
          : "";

      if (enableVoice && preGeneratedVoiceBase64) {
        try {
          const cleanBase64 = preGeneratedVoiceBase64.replace(
            /^data:audio\/[a-zA-Z0-9.+-]+;base64,/,
            "",
          );
          const decoded = Buffer.from(cleanBase64, "base64");
          if (decoded.length > 500) {
            voiceBuf = decoded;
            voiceStatus = "merged-capcut";
          }
        } catch {
          voiceBuf = null;
        }
      }

      if (!voiceBuf && enableVoice && voiceScript) {
        const requestedProvider: MarketallVoiceProvider =
          body.voiceProvider === "google" || body.voiceProvider === "elevenlabs"
            ? body.voiceProvider
            : "capcut";
        try {
          const result = await generateSmartVietnameseVoice(voiceScript, {
            provider: requestedProvider,
            timeoutMs: 110_000,
            fallbackGoogle: true,
          });
          voiceBuf = result.audio;
          voiceStatus = `merged-${result.providerUsed}`;
        } catch (err) {
          voiceStatus = `voice-error: ${err instanceof Error ? err.message : "unknown"}`;
        }
      }

      let finalBuf: Buffer = rawBuffers[0];
      let ffmpegStatus = "ok";
      try {
        finalBuf = await processFinalVideo({
          inputBuffers: rawBuffers,
          bottomPercent: cropBottom,
          voiceBuffer: voiceBuf,
          bgmPath: bgmResolved.path,
          stripSourceAudio,
          checkFashionQuality: stripSourceAudio,
          subtitleText: enableSubtitles ? voiceScript : undefined,
        });
      } catch (err) {
        if (err instanceof FashionClipQualityError) {
          return NextResponse.json(
            {
              error: err.message,
              code:
                err instanceof RepeatedFashionScenesError
                  ? "FASHION_REPEAT_SCENE"
                  : "FASHION_CLIP_QUALITY",
            },
            { status: 422 },
          );
        }
        if (stripSourceAudio) {
          console.error("Fashion video export failed", err);
          return NextResponse.json(
            {
              error:
                "Không dựng được video thời trang. Hãy kiểm tra clip nguồn và bản nhạc đã chọn.",
            },
            { status: 500 },
          );
        }
        ffmpegStatus = `fallback-raw: ${err instanceof Error ? err.message : "ffmpeg failed"}`;
        finalBuf = rawBuffers[0];
      }

      return new NextResponse(new Uint8Array(finalBuf), {
        status: 200,
        headers: {
          "Content-Type": "video/mp4",
          "Cache-Control": "no-store",
          "X-Crop-Bottom": String(cropBottom),
          "X-Voice-Status": encodeURIComponent(voiceStatus.slice(0, 180)),
          "X-Bgm-Used": encodeURIComponent(bgmResolved.name),
          "X-Ffmpeg-Status": encodeURIComponent(ffmpegStatus.slice(0, 180)),
        },
      });
    }

    if (body.action === "status") {
      try {
        const res = await callBridge(token, "/status");
        if (!res.ok) {
          return NextResponse.json(
            { connected: false, error: "LOCAL_PAIRING_REJECTED" },
            { status: 401 },
          );
        }
        const status = await res.json();
        return NextResponse.json({
          connected: true,
          worker: status.worker,
          remainingJobs: status.remainingJobs,
          jobs: status.jobs || [],
        });
      } catch (err) {
        const code =
          err instanceof Error ? err.message : "LOCAL_BRIDGE_UNAVAILABLE";
        return NextResponse.json({
          connected: false,
          worker: { connected: false, ready: false },
          remainingJobs: 0,
          error: code,
        });
      }
    }

    if (body.action === "generate") {
      const readiness = await callBridge(token, "/status");
      if (!readiness.ok) {
        return NextResponse.json(
          { error: "LOCAL_PAIRING_REJECTED" },
          { status: 401 },
        );
      }
      const state = await readiness.json();
      if (!state.worker?.connected || !state.worker?.ready) {
        return NextResponse.json(
          { error: "WORKER_NOT_READY" },
          { status: 400 },
        );
      }
      if ((state.remainingJobs ?? 0) < 1) {
        return NextResponse.json({ error: "LOCAL_JOB_LIMIT" }, { status: 400 });
      }

      const durationSec =
        Number.isInteger(body.durationSec) &&
        body.durationSec >= 4 &&
        body.durationSec <= 20
          ? body.durationSec
          : 15;

      const requestedPrompt = String(body.prompt || "").trim();
      const isFashionFrames = body.flowMode === "frames";
      const bridgePrompt = isFashionFrames
        ? requestedPrompt
        : expandPromptForLongDuration(requestedPrompt, durationSec);

      const multiImages = Array.isArray(body.images)
        ? body.images.filter(
            (x: unknown) =>
              typeof x === "string" && x.startsWith("data:image/"),
          )
        : [];
      const isFlowImage = body.flowMode === "image";
      if (isFashionFrames && multiImages.length !== 1) {
        return NextResponse.json(
          { error: "Cảnh thời trang cần đúng một ảnh bắt đầu." },
          { status: 400 },
        );
      }
      const useMulti = multiImages.length >= 2 && multiImages.length <= 3;

      const res = await callBridge(token, "/jobs", {
        kind: "generate",
        engine: isFlowImage
          ? "flow-image"
          : useMulti
            ? "fashion-ingredients"
            : "create-ui",
        ...(isFlowImage || useMulti
          ? { images: multiImages }
          : { image: multiImages[0] || body.image }),
        prompt: isFlowImage ? requestedPrompt : bridgePrompt,
        durationSec,
        confirmGeneration: true,
      });

      const job = await res.json();
      if (!res.ok) {
        return NextResponse.json(
          { error: job.error || "LOCAL_SUBMISSION_FAILED" },
          { status: 400 },
        );
      }

      return NextResponse.json({ job });
    }

    if (body.action === "fetch-image") {
      const jobId = String(body.jobId || "").trim();
      if (!jobId) {
        return NextResponse.json({ error: "MISSING_JOB_ID" }, { status: 400 });
      }
      const imgRes = await callBridge(
        token,
        `/clips/${encodeURIComponent(jobId)}.jpg`,
      );
      if (!imgRes.ok) {
        return NextResponse.json(
          { error: `IMAGE_DOWNLOAD_FAILED (${jobId})` },
          { status: 502 },
        );
      }
      const ct = (imgRes.headers.get("content-type") || "image/jpeg").split(
        ";",
      )[0];
      const buf = Buffer.from(await imgRes.arrayBuffer());
      return NextResponse.json({
        dataUrl: `data:${ct};base64,${buf.toString("base64")}`,
      });
    }

    if (body.action === "poll") {
      const jobId = String(body.jobId || "");
      const res = await callBridge(token, "/status");
      if (!res.ok) {
        return NextResponse.json(
          { error: "LOCAL_PAIRING_REJECTED" },
          { status: 401 },
        );
      }
      const status = await res.json();
      const job = (status.jobs || []).find(
        (j: { id?: string }) => j.id === jobId,
      );
      if (!job) {
        return NextResponse.json(
          { error: "PREVIOUS_JOB_NOT_IN_BRIDGE" },
          { status: 404 },
        );
      }
      return NextResponse.json({ job, remainingJobs: status.remainingJobs });
    }

    return NextResponse.json({ error: "INVALID_ACTION" }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "BRIDGE_ERROR" },
      { status: 400 },
    );
  }
}

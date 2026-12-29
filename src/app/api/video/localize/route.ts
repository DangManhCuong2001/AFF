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

const VIDEO_CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Expose-Headers":
    "X-Voice-Status, X-Localize-Title, X-Localize-Narration, X-Localize-Blur-Bands, X-Localize-Duration, X-Localize-Ocr, X-Saved-Public-Url",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: VIDEO_CORS_HEADERS });
}

export async function GET() {
  return NextResponse.json(
    {
      ok: true,
      ffmpeg: Boolean(resolveFfmpegBin()),
      appleVisionOcr: existsSync(
        path.join(process.cwd(), "tools", "vision-ocr", "detect-zh"),
      ),
    },
    { headers: VIDEO_CORS_HEADERS },
  );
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
      "ffmpeg",
    ),
  ].filter(Boolean) as string[];
  for (const c of candidates) {
    if (existsSync(c)) return c;
  }
  return null;
}

async function probeMedia(
  ffmpegBin: string,
  filePath: string,
): Promise<{
  durationSec: number;
  width: number;
  height: number;
  hasAudio: boolean;
}> {
  try {
    await execFileAsync(ffmpegBin, ["-i", filePath], { timeout: 10_000 });
    return { durationSec: 15, width: 720, height: 1280, hasAudio: false };
  } catch (err: unknown) {
    const stderr = String((err as { stderr?: string })?.stderr || "");
    const durMatch = stderr.match(/Duration:\s*(\d{2}):(\d{2}):(\d{2}\.\d+)/);
    const durationSec = durMatch
      ? Number(durMatch[1]) * 3600 +
        Number(durMatch[2]) * 60 +
        Number(durMatch[3])
      : 15;
    const dimMatch = stderr.match(/Video:.*?,\s*(\d{2,5})x(\d{2,5})/);
    const width = dimMatch ? Number(dimMatch[1]) : 720;
    const height = dimMatch ? Number(dimMatch[2]) : 1280;
    const hasAudio = /Stream #\d+:\d+.*Audio:/i.test(stderr);
    return { durationSec, width, height, hasAudio };
  }
}

interface ChineseTextBand {
  yStartPct: number;
  yEndPct: number;
  xStartPct?: number;
  xEndPct?: number;
  startSec?: number;
  endSec?: number;
}

interface SubtitleLine {
  startSec: number;
  endSec: number;
  text: string;
}

interface LocalizationPlan {
  productSummary: string;
  chineseTranscript: string;
  vietnameseNarration: string;
  narrationSegments?: SubtitleLine[];
  chineseTextBands: ChineseTextBand[];
  vietnameseSubtitles: SubtitleLine[];
  hookTitle: string;
  recommendedEndSec?: number;
}

function formatAssTime(sec: number): string {
  const s = Math.max(0, sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  const whole = Math.floor(rem);
  const cs = Math.min(99, Math.round((rem - whole) * 100));
  return `${h}:${String(m).padStart(2, "0")}:${String(whole).padStart(2, "0")}.${String(cs).padStart(2, "0")}`;
}

function escapeAssText(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/\{/g, "(")
    .replace(/\}/g, ")")
    .replace(/\r?\n/g, "\\N")
    .trim();
}

/**
 * Splits a full Vietnamese narration into crisp 5-8 word TikTok-style subtitle chunks
 * synced precisely to [audioStartSec, audioStartSec + actualSpokenDurSec] with natural punctuation pause weights.
 */
function buildTimedSubtitlesFromNarration(
  narration: string,
  audioStartSec: number,
  actualSpokenDurSec: number,
): SubtitleLine[] {
  const clean = narration.replace(/\s+/g, " ").trim();
  if (!clean) return [];

  // Split by punctuation first, then wrap long clauses into <= 8 words per line
  const rawParts = clean
    .split(/(?<=[.!?,;…])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const lines: string[] = [];
  for (const part of rawParts) {
    const words = part.split(/\s+/);
    if (words.length <= 8) {
      lines.push(part);
    } else {
      for (let i = 0; i < words.length; i += 7) {
        lines.push(words.slice(i, i + 7).join(" "));
      }
    }
  }

  // Weight each line by spoken syllable/char length PLUS natural TTS pause after punctuation
  const weights = lines.map((l) => {
    const base = Math.max(4, l.replace(/\s+/g, "").length);
    const pauseBonus = /[.!?…]$/.test(l) ? 6.5 : /[,;:]$/.test(l) ? 3.0 : 0.8;
    return base + pauseBonus;
  });
  const totalWeight = weights.reduce((sum, w) => sum + w, 0);
  const usableDur = Math.max(1.5, actualSpokenDurSec);
  let cursor = Math.max(0, audioStartSec);

  return lines.map((text, idx) => {
    const dur = Math.max(0.55, (weights[idx] / totalWeight) * usableDur);
    const startSec = cursor;
    const endSec = cursor + dur;
    cursor = endSec;
    return { startSec, endSec, text };
  });
}

function generateAssFile(params: {
  width: number;
  height: number;
  subtitles: SubtitleLine[];
  subtitleCenterYPct: number;
  topHookTitle?: string;
  studioMode?: boolean;
  totalDurationSec?: number;
}): string {
  const {
    width,
    height,
    subtitles,
    subtitleCenterYPct,
    topHookTitle,
    studioMode,
    totalDurationSec,
  } = params;
  // Convert center Y percentage (0=top, 100=bottom) to ASS MarginV (distance from bottom for Alignment=2)
  const marginV = studioMode
    ? 175
    : Math.max(
        40,
        Math.min(
          Math.round(height * 0.45),
          Math.round(height * (1 - subtitleCenterYPct / 100) - 20),
        ),
      );
  const fontSize = studioMode
    ? Math.max(32, Math.round(width * 0.052))
    : Math.max(28, Math.round(width * 0.05));
  const hookFontSize = Math.max(30, Math.round(width * 0.049));

  const header = `[Script Info]
ScriptType: v4.00+
PlayResX: ${width}
PlayResY: ${height}
WrapStyle: 1
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,Arial,${fontSize},&H00FFFFFF,&H0000FFFF,&H00101018,&H88000000,-1,0,0,0,100,100,0,0,1,3.5,1.5,2,42,42,${marginV},1
Style: Hook,Arial,${hookFontSize},&H005CD1FF,&H0000FFFF,&H00101018,&H99000000,-1,0,0,0,100,100,0,0,1,3.2,1.2,8,34,34,126,1
Style: BrandTitle,Arial,30,&H00FFFFFF,&H00FFFFFF,&H000D0E12,&H00000000,-1,0,0,0,100,100,1,0,1,2.0,0,7,128,32,36,1
Style: BrandSub,Arial,20,&H00248CFF,&H00248CFF,&H000D0E12,&H00000000,-1,0,0,0,100,100,1.5,0,1,1.5,0,7,128,32,74,1
Style: CtaBar,Arial,22,&H00D4D4D8,&H00D4D4D8,&H000D0E12,&H00000000,-1,0,0,0,100,100,0.5,0,1,1.5,0,2,36,36,118,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;

  const endAss = totalDurationSec ? formatAssTime(totalDurationSec) : "0:01:00.00";
  let studioEvents = "";
  if (studioMode && totalDurationSec) {
    studioEvents += `Dialogue: 1,0:00:00.00,${endAss},BrandTitle,,0,0,0,,ĐỒ HAY MỖI NGÀY\n`;
    studioEvents += `Dialogue: 1,0:00:00.00,${endAss},BrandSub,,0,0,0,,REVIEW ĐỒ HAY · GIÁ TỐT MỖI NGÀY\n`;
    studioEvents += `Dialogue: 1,0:00:00.00,${endAss},CtaBar,,0,0,0,,► Bấm giỏ hàng góc trái xem ưu đãi ngay\n`;
  }
  const hookEvent =
    topHookTitle && topHookTitle.trim() && totalDurationSec
      ? `Dialogue: 1,0:00:00.00,${endAss},Hook,,0,0,0,,${escapeAssText(topHookTitle.trim().toUpperCase())}\n`
      : "";

  const events = subtitles
    .filter((s) => s.text.trim())
    .map(
      (s) =>
        `Dialogue: 0,${formatAssTime(s.startSec)},${formatAssTime(s.endSec)},Default,,0,0,0,,${escapeAssText(s.text)}`,
    )
    .join("\n");

  return `${header}${studioEvents}${hookEvent}${events}\n`;
}

async function analyzeChineseVideoWithGemini(params: {
  audioBuf: Buffer | null;
  frameBuffers: { timeSec: number; data: Buffer }[];
  durationSec: number;
  fileNameHint: string;
  autoTrimUnderSec?: number;
}): Promise<LocalizationPlan> {
  const { audioBuf, frameBuffers, durationSec, fileNameHint, autoTrimUnderSec = 0 } = params;
  const shouldAutoTrim = autoTrimUnderSec > 0 && durationSec > autoTrimUnderSec;
  const minWords = Math.round(durationSec * 3.5);
  const targetWords = Math.round(durationSec * 3.8);
  const maxWords = Math.round(durationSec * 4.1);

  const fallback: LocalizationPlan = {
    productSummary: fileNameHint.replace(/\.[^.]+$/, ""),
    chineseTranscript: "",
    vietnameseNarration:
      "Mọi người xem món đồ trang trí siêu xinh này nè! Thiết kế tinh tế, màu sắc nổi bật giúp không gian nhà cửa nhìn ấm cúng và có điểm nhấn hẳn lên. Dùng cực kỳ tiện, treo lên là thấy đẹp ngay, ai đang tìm đồ decor đẹp mà giá mềm thì bấm vào giỏ hàng bên dưới chốt liền nha!",
    chineseTextBands: [
      {
        yStartPct: 71,
        yEndPct: 84,
        xStartPct: 5,
        xEndPct: 95,
        startSec: 0,
        endSec: durationSec,
      },
    ],
    vietnameseSubtitles: [],
    hookTitle: "Món đồ decor siêu xinh ai nhìn cũng mê!",
  };

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return fallback;

  const parts: Record<string, unknown>[] = [];
  if (audioBuf && audioBuf.length > 500 && audioBuf.length < 12_000_000) {
    parts.push({
      inlineData: { mimeType: "audio/mpeg", data: audioBuf.toString("base64") },
    });
  }
  for (const frame of frameBuffers) {
    parts.push({
      text: `[Frame at ${frame.timeSec.toFixed(1)}s]`,
    });
    parts.push({
      inlineData: {
        mimeType: "image/jpeg",
        data: frame.data.toString("base64"),
      },
    });
  }

  parts.push({
    text: `You are an expert Vietnamese TikTok/Reels localization director.
I attached the audio track and ${frameBuffers.length} sampled frames from a ${durationSec.toFixed(1)}-second Chinese product video (filename hint: "${fileNameHint}").

Analyze BOTH the Chinese speech in the audio AND any burned-in Chinese text/subtitles/banners visible in the frames, then return STRICT VALID JSON:
{
  "productSummary": "Short Vietnamese description of the product shown",
  "chineseTranscript": "Original Chinese speech you heard (if any)",${
      shouldAutoTrim
        ? `
  "recommendedEndSec": 48,`
        : ""
    }
  "vietnameseNarration": "${
      shouldAutoTrim
        ? `Natural, engaging Vietnamese KOC review voiceover translating & adapting ONLY the content from 0s up to your chosen recommendedEndSec (DO NOT mention products that appear after recommendedEndSec). NO Chinese words!`
        : `Natural, engaging Vietnamese KOC review voiceover translating & adapting the Chinese content into natural Vietnamese (aim for ~${minWords}-${maxWords} words). NO Chinese words!`
    }",
  "narrationSegments": [
    {
      "startSec": 0.0,
      "endSec": 4.5,
      "text": "Vietnamese voiceover sentence matching ONLY what is spoken/shown from 0.0s to 4.5s"
    },
    {
      "startSec": 4.8,
      "endSec": 10.5,
      "text": "Next Vietnamese voiceover sentence matching ONLY what is spoken/shown from 4.8s to 10.5s"
    }
  ],
  "hookTitle": "Catchy Vietnamese title <= 65 chars for TikTok/Reels",
  "chineseTextBands": [
    {
      "yStartPct": 72,
      "yEndPct": 83,
      "xStartPct": 8,
      "xEndPct": 92,
      "startSec": 0,
      "endSec": ${durationSec.toFixed(1)}
    }
  ]
}
${
      shouldAutoTrim
        ? `
CRITICAL RULE for "recommendedEndSec":
- The original video is too long for Reels/TikTok Shorts. Listen carefully to the Chinese narration and inspect the frames between 22s and ${autoTrimUnderSec}s.
- Pick "recommendedEndSec" (a number strictly between 24 and ${autoTrimUnderSec}) right at the MOST NATURAL ending boundary where a complete product showcase / section finishes — NEVER cut in the middle of explaining a product or mid-sentence!
`
        : ""
    }
CRITICAL RULES for "narrationSegments" (FULL TRANSLATION + SCENE-BY-SCENE SYNC):
- Listen carefully to EVERY Chinese spoken sentence in the audio AND inspect every [Frame at Xs] timestamp.
- DO NOT summarize or skip sentences! Translate and adapt 100% of the Chinese narration into lively Vietnamese KOC review voiceover covering the ENTIRE video from 0.0s to ${shouldAutoTrim ? "recommendedEndSec" : `${durationSec.toFixed(1)}s`}.
- Group the narration into 5 to 8 well-paced chronological scene segments (each ~5s to 9s long) synced 1:1 to what is shown & spoken during [startSec, endSec]. NEVER talk about product B while product A is still on screen!
- LENGTH REQUIREMENT: Voiceover is played at 1.16x speed (~4.9 Vietnamese words/second), so each segment MUST contain roughly ((endSec - startSec) * 4.4) Vietnamese words — for example, a 7-second segment should have ~30 Vietnamese words, and a 45-second video MUST total ~180-210 Vietnamese words across all segments (NEVER write a short 70-100 word summary!).
- If a segment is a visual demo without speech, still briefly narrate the exact visual action/feature shown on screen during [startSec, endSec] so there are NO long awkward silences!
- ${shouldAutoTrim ? "ALL segments MUST have endSec <= recommendedEndSec." : `ALL segments MUST have endSec <= ${durationSec.toFixed(1)}.`}
- End the last segment with a natural Vietnamese CTA (e.g. bấm giỏ hàng bên dưới chốt ngay nha). NO Chinese characters anywhere!

CRITICAL RULES for "chineseTextBands":
- Inspect EVERY frame carefully for burned-in Chinese subtitles, top titles, or watermarks!
- Report TIGHT vertical percentage bounds (yStartPct to yEndPct, where 0=top, 100=bottom) covering ONLY the exact text height (typically a slim 4% to 6% band for 1 line of subtitles — do NOT make it tall!).
- If Chinese subtitles only appear in part of the video (e.g., from 25s to ${durationSec.toFixed(0)}s), set startSec slightly earlier (e.g., 24) and endSec to ${durationSec.toFixed(1)} so the clean part stays unblurred!
- If you see NO burned-in Chinese text in any frame, return an empty array [].`,
  });

  for (const model of [
    "gemini-flash-latest",
    "gemini-flash-lite-latest",
    "gemini-3.5-flash-lite",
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
              temperature: 0.4,
            },
          }),
          signal: AbortSignal.timeout(35_000),
        },
      );
      if (!res.ok) continue;
      const data = await res.json();
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
      if (text) {
        const parsed = JSON.parse(text);
        const rawEnd = Number(parsed.recommendedEndSec || 0);
        const recommendedEndSec =
          shouldAutoTrim && Number.isFinite(rawEnd) && rawEnd >= 20
            ? Math.min(autoTrimUnderSec, Math.max(22, Number(rawEnd.toFixed(1))))
            : shouldAutoTrim
              ? autoTrimUnderSec
              : undefined;
        const effectiveEnd = recommendedEndSec || durationSec;
        const parsedSegments: SubtitleLine[] = Array.isArray(
          parsed.narrationSegments,
        )
          ? parsed.narrationSegments
              .map((s: Record<string, unknown>) => ({
                startSec: Math.max(0, Number(s.startSec ?? 0)),
                endSec: Math.min(effectiveEnd, Number(s.endSec ?? 0)),
                text: String(s.text || "").trim(),
              }))
              .filter(
                (s: SubtitleLine) =>
                  Number.isFinite(s.startSec) &&
                  Number.isFinite(s.endSec) &&
                  s.endSec > s.startSec + 0.4 &&
                  s.startSec < effectiveEnd - 0.4 &&
                  s.text.length > 0,
              )
              .sort((a: SubtitleLine, b: SubtitleLine) => a.startSec - b.startSec)
              .slice(0, 24)
          : [];
        const joinedSegText = parsedSegments.map((s) => s.text).join(" ").trim();
        const narrationText =
          String(parsed.vietnameseNarration || "").trim() || joinedSegText;
        if (narrationText) {
          const bands: ChineseTextBand[] = Array.isArray(
            parsed.chineseTextBands,
          )
            ? parsed.chineseTextBands
                .map((b: Record<string, unknown>) => ({
                  yStartPct: Math.max(
                    0,
                    Math.min(95, Number(b.yStartPct) || 72),
                  ),
                  yEndPct: Math.max(5, Math.min(100, Number(b.yEndPct) || 84)),
                  xStartPct: Math.max(
                    0,
                    Math.min(80, Number(b.xStartPct ?? 4)),
                  ),
                  xEndPct: Math.max(20, Math.min(100, Number(b.xEndPct ?? 96))),
                  startSec: Math.max(0, Number(b.startSec ?? 0)),
                  endSec: Math.min(
                    durationSec,
                    Number(b.endSec ?? durationSec),
                  ),
                }))
                .filter((b: ChineseTextBand) => b.yEndPct > b.yStartPct + 2)
                .slice(0, 3)
            : [];
          return {
            productSummary: String(
              parsed.productSummary || fallback.productSummary,
            ),
            chineseTranscript: String(parsed.chineseTranscript || ""),
            vietnameseNarration: narrationText,
            narrationSegments:
              parsedSegments.length >= 2 ? parsedSegments : undefined,
            hookTitle: String(parsed.hookTitle || fallback.hookTitle).trim(),
            chineseTextBands: bands,
            vietnameseSubtitles: [],
            recommendedEndSec,
          };
        }
      }
    } catch {
      continue;
    }
  }
  return fallback;
}

interface OcrDetection {
  file: string;
  text: string;
  xPct: number;
  yPct: number;
  wPct: number;
  hPct: number;
}

/**
 * Runs native macOS Apple Vision OCR (VNRecognizeTextRequest zh-Hans/zh-Hant)
 * across sampled video frames to get PIXEL-EXACT bounding boxes & exact timestamps
 * of every burned-in Chinese subtitle / text region!
 */
async function detectChineseBandsWithAppleVision(params: {
  ffmpegBin: string;
  inputPath: string;
  targetDur: number;
  id: string;
  tempFiles: string[];
}): Promise<ChineseTextBand[] | null> {
  const visionBin = path.join(
    process.cwd(),
    "tools",
    "vision-ocr",
    "detect-zh",
  );
  if (!existsSync(visionBin)) return null;

  const stepSec = Math.max(1.2, Math.min(2.0, params.targetDur / 24));
  const frameEntries: {
    timeSec: number;
    filePath: string;
    fileName: string;
  }[] = [];
  for (let t = 0.5; t < params.targetDur; t += stepSec) {
    const idx = frameEntries.length;
    const fileName = `mkt-ocr-${params.id}-${String(idx).padStart(3, "0")}.jpg`;
    const filePath = path.join(os.tmpdir(), fileName);
    frameEntries.push({ timeSec: t, filePath, fileName });
    params.tempFiles.push(filePath);
  }
  if (frameEntries.length === 0) return null;

  // Extract all frames in ONE super-fast ffmpeg pass using fps filter
  const outPattern = path.join(os.tmpdir(), `mkt-ocr-${params.id}-%03d.jpg`);
  const fpsRate = (1 / stepSec).toFixed(4);
  try {
    await execFileAsync(
      params.ffmpegBin,
      [
        "-v",
        "error",
        "-y",
        "-i",
        params.inputPath,
        "-t",
        String(params.targetDur),
        "-vf",
        `scale=720:1280:force_original_aspect_ratio=increase,crop=720:1280,fps=${fpsRate}`,
        "-q:v",
        "4",
        outPattern,
      ],
      { timeout: 25_000 },
    );
  } catch {
    return null;
  }

  // Collect actual generated files (ffmpeg %03d starts at 001)
  const actualFiles: { timeSec: number; filePath: string; fileName: string }[] =
    [];
  for (let i = 1; i <= frameEntries.length + 3; i++) {
    const fileName = `mkt-ocr-${params.id}-${String(i).padStart(3, "0")}.jpg`;
    const filePath = path.join(os.tmpdir(), fileName);
    if (existsSync(filePath)) {
      params.tempFiles.push(filePath);
      actualFiles.push({
        timeSec: Math.min(params.targetDur, (i - 0.5) * stepSec),
        filePath,
        fileName,
      });
    }
  }
  if (actualFiles.length === 0) return null;

  try {
    const { stdout } = await execFileAsync(
      visionBin,
      actualFiles.map((f) => f.filePath),
      { timeout: 25_000, maxBuffer: 2 * 1024 * 1024 },
    );
    const detections = JSON.parse(stdout.trim() || "[]") as OcrDetection[];
    if (!Array.isArray(detections) || detections.length === 0) {
      return [];
    }

    const timeByFile = new Map(actualFiles.map((f) => [f.fileName, f.timeSec]));

    // Filter out tiny noisy detections (e.g., 1 stray char on a product tag) — keep real subtitle/title lines
    const valid = detections.filter(
      (d) => d.text.length >= 2 && d.hPct >= 1.2 && d.hPct <= 14 && d.wPct >= 4,
    );
    if (valid.length === 0) return [];

    // Cluster detections by vertical center Y (within 5% vertical proximity -> same subtitle/title band)
    type Cluster = {
      yStartPct: number;
      yEndPct: number;
      xStartPct: number;
      xEndPct: number;
      minSec: number;
      maxSec: number;
      count: number;
    };
    const clusters: Cluster[] = [];

    for (const d of valid) {
      const t = timeByFile.get(d.file) ?? 0;
      const dTop = d.yPct;
      const dBot = d.yPct + d.hPct;
      const dMid = (dTop + dBot) / 2;

      const match = clusters.find((c) => {
        const cMid = (c.yStartPct + c.yEndPct) / 2;
        return Math.abs(dMid - cMid) <= 5.5;
      });
      if (match) {
        match.yStartPct = Math.min(match.yStartPct, dTop);
        match.yEndPct = Math.max(match.yEndPct, dBot);
        match.xStartPct = Math.min(match.xStartPct, d.xPct);
        match.xEndPct = Math.max(match.xEndPct, d.xPct + d.wPct);
        match.minSec = Math.min(match.minSec, t);
        match.maxSec = Math.max(match.maxSec, t);
        match.count++;
      } else {
        clusters.push({
          yStartPct: dTop,
          yEndPct: dBot,
          xStartPct: d.xPct,
          xEndPct: d.xPct + d.wPct,
          minSec: t,
          maxSec: t,
          count: 1,
        });
      }
    }

    // Sort by frequency (most persistent subtitle band first) and return tight exact pixel bounds!
    return clusters
      .sort((a, b) => b.count - a.count)
      .slice(0, 3)
      .map((c) => ({
        yStartPct: Math.max(0, c.yStartPct - 0.8),
        yEndPct: Math.min(100, c.yEndPct + 0.8),
        xStartPct: Math.max(2, c.xStartPct - 4),
        xEndPct: Math.min(98, c.xEndPct + 4),
        startSec: Math.max(0, c.minSec - stepSec),
        endSec: Math.min(params.targetDur, c.maxSec + stepSec),
      }));
  } catch {
    return null;
  }
}

export async function POST(req: NextRequest) {
  const ffmpegBin = resolveFfmpegBin();
  if (!ffmpegBin) {
    return NextResponse.json(
      { error: "Chưa tìm thấy binary ffmpeg trên máy." },
      { status: 500 },
    );
  }

  const tempFiles: string[] = [];
  try {
    const form = await req.formData();
    const file = form.get("file");
    const localPublicPath = String(form.get("localPublicPath") || "").trim();

    let inputPath = "";
    let fileNameHint = "video.mp4";
    const id = crypto.randomUUID().slice(0, 8);

    if (file instanceof File && file.size > 500) {
      fileNameHint = file.name;
      inputPath = path.join(os.tmpdir(), `mkt-loc-in-${id}.mp4`);
      await writeFile(inputPath, Buffer.from(await file.arrayBuffer()));
      tempFiles.push(inputPath);
    } else if (localPublicPath) {
      // Allow testing local files safely inside public/vids-input/
      const safeRel = localPublicPath.replace(/^\/+/, "");
      const resolved = path.resolve(process.cwd(), "public", safeRel);
      const allowedRoot = path.resolve(process.cwd(), "public", "vids-input");
      if (!resolved.startsWith(allowedRoot) || !existsSync(resolved)) {
        return NextResponse.json(
          { error: "Không tìm thấy file video nguồn hợp lệ." },
          { status: 400 },
        );
      }
      inputPath = resolved;
      fileNameHint = path.basename(resolved);
    } else {
      return NextResponse.json(
        { error: "Vui lòng tải lên 1 file video Trung Quốc (MP4/MOV)." },
        { status: 400 },
      );
    }

    const voiceProvider: MarketallVoiceProvider =
      form.get("voiceProvider") === "google" ||
      form.get("voiceProvider") === "elevenlabs"
        ? (form.get("voiceProvider") as MarketallVoiceProvider)
        : "capcut";
    const maxDurationSec = Math.max(
      0,
      Math.min(90, Number(form.get("maxDurationSec") ?? 0)),
    );
    const autoTrimUnderSec = Math.max(
      0,
      Math.min(88, Number(form.get("autoTrimUnderSec") ?? 0)),
    );
    const customNarration = String(form.get("customNarration") || "").trim();
    const saveToPublicName = String(form.get("saveToPublicName") || "").trim();
    const bgmChoice = String(form.get("bgm") || "auto").trim();

    // Optional AI Video Clip to interleave with Original Video (from uploaded file OR existing Vipee Library URL)
    let aiClipPath: string | null = null;
    let aiClipDur = 0;
    const aiClipFile = form.get("aiClip");
    const aiClipUrl = String(form.get("aiClipUrl") || "").trim();
    if (aiClipFile instanceof File && aiClipFile.size > 500) {
      const tmpAi = path.join(os.tmpdir(), `mkt-loc-ai-${id}.mp4`);
      await writeFile(tmpAi, Buffer.from(await aiClipFile.arrayBuffer()));
      tempFiles.push(tmpAi);
      const aiMedia = await probeMedia(ffmpegBin, tmpAi);
      if (aiMedia.durationSec >= 2) {
        aiClipPath = tmpAi;
        aiClipDur = aiMedia.durationSec;
      }
    } else if (aiClipUrl && /^https?:\/\//i.test(aiClipUrl)) {
      try {
        const aiRes = await fetch(aiClipUrl, { signal: AbortSignal.timeout(20_000) });
        if (aiRes.ok) {
          const aiBuf = Buffer.from(await aiRes.arrayBuffer());
          if (aiBuf.length > 500) {
            const tmpAi = path.join(os.tmpdir(), `mkt-loc-ai-${id}.mp4`);
            await writeFile(tmpAi, aiBuf);
            tempFiles.push(tmpAi);
            const aiMedia = await probeMedia(ffmpegBin, tmpAi);
            if (aiMedia.durationSec >= 2) {
              aiClipPath = tmpAi;
              aiClipDur = aiMedia.durationSec;
            }
          }
        }
      } catch {
        // ignore failed AI clip download and proceed with original only
      }
    }

    // Anti-reup / visual remix options
    const colorGrade = form.get("colorGrade") !== "false";
    const zoomSpeed = form.get("zoomSpeed") !== "false";
    const mirror = form.get("mirror") === "true";
    const reviewFrame = form.get("reviewFrame") === "true";
    const brandLogo = form.get("brandLogo") !== "false";
    const smartRecut = form.get("smartRecut") === "true";

    const nobgLogoPath = path.join(
      process.cwd(),
      "public",
      "logo-do-hay-moi-ngay-nobg.png",
    );
    const fallbackLogoPath = path.join(
      process.cwd(),
      "public",
      "logo-do-hay-moi-ngay.png",
    );
    const activeLogoPath = brandLogo
      ? existsSync(nobgLogoPath)
        ? nobgLogoPath
        : existsSync(fallbackLogoPath)
          ? fallbackLogoPath
          : null
      : null;
    // Keep natural 1.0x video speed when interleaving AI clip so footage never looks rushed!
    const videoSpeedFactor = aiClipPath ? 1.0 : zoomSpeed || smartRecut ? 1.03 : 1.0;

    // Resolve optional background music track from public/bgm/
    let bgmPath: string | null = null;
    let bgmUsedName = "";
    if (bgmChoice !== "none") {
      const bgmDir = path.join(process.cwd(), "public", "bgm");
      if (existsSync(bgmDir)) {
        const { readdir } = await import("node:fs/promises");
        const tracks = (await readdir(bgmDir))
          .filter(
            (f) => /\.(mp3|m4a|wav|aac|ogg)$/i.test(f) && !f.startsWith("."),
          )
          .sort();
        if (tracks.length > 0) {
          const picked =
            bgmChoice !== "auto" && tracks.includes(bgmChoice)
              ? bgmChoice
              : tracks[Math.floor(Math.random() * tracks.length)];
          bgmPath = path.join(bgmDir, picked);
          bgmUsedName = picked;
        }
      }
    }

    const media = await probeMedia(ffmpegBin, inputPath);
    const needsContentTrim =
      autoTrimUnderSec > 0 && media.durationSec > autoTrimUnderSec;
    let sourceDur =
      maxDurationSec > 0
        ? Math.min(media.durationSec, maxDurationSec)
        : needsContentTrim
          ? Math.min(media.durationSec, autoTrimUnderSec + 2)
          : media.durationSec;

    // Build dynamic Re-Cut Edit Decision List:
    // - If an AI Video clip is attached: interleave AI Hook + Orig slices + AI Mid + Orig slices + AI Outro!
    // - Otherwise if smartRecut is on: Climax Hook + interleaved Orig jump-cuts + alternating camera angles.
    type RecutSegment = {
      src: "orig" | "ai";
      start: number;
      end: number;
      angle: "hook" | "wide" | "left" | "right" | "center";
    };
    const recutSegments: RecutSegment[] = [];

    if (aiClipPath && aiClipDur >= 2) {
      // Split AI clip into 3 crisp scenes (Opening Hook, Mid Interlude, Closing CTA)
      const aiThird = aiClipDur / 3;
      const aiHook: RecutSegment = {
        src: "ai",
        start: 0,
        end: Number(Math.min(aiClipDur, Math.max(2.0, aiThird * 1.15)).toFixed(2)),
        angle: "wide",
      };
      const aiMid: RecutSegment = {
        src: "ai",
        start: Number(aiThird.toFixed(2)),
        end: Number(Math.min(aiClipDur, aiThird * 2.05).toFixed(2)),
        angle: "center",
      };
      const aiEnd: RecutSegment = {
        src: "ai",
        start: Number((aiThird * 2).toFixed(2)),
        end: Number(aiClipDur.toFixed(2)),
        angle: "wide",
      };

      // Extract 4 crisp Original product slices (~2.6-2.8s each = ~10.8s total)
      // Paired with ~8s AI clip => ~43% AI / ~57% Original (~19s total, ideal high-retention TikTok pace!)
      const origSliceCount = 4;
      const usableSpan = Math.max(3, sourceDur - 0.8);
      const step = usableSpan / origSliceCount;
      const origSlices: { start: number; end: number }[] = [];
      for (let i = 0; i < origSliceCount; i++) {
        const s = 0.3 + i * step;
        const dur = Math.min(step * 0.85, 2.75);
        if (s + dur <= sourceDur) {
          origSlices.push({
            start: Number(s.toFixed(2)),
            end: Number((s + dur).toFixed(2)),
          });
        }
      }
      const angleCycle: RecutSegment["angle"][] = ["left", "wide", "right", "center"];
      const origSegs: RecutSegment[] = origSlices.map((s, idx) => ({
        src: "orig",
        ...s,
        angle: angleCycle[idx % angleCycle.length],
      }));

      // Interleave: AI Hook -> 2 Orig -> AI Mid -> remaining Orig -> AI Outro
      recutSegments.push(aiHook);
      const splitPoint = Math.max(1, Math.floor(origSegs.length / 2));
      recutSegments.push(...origSegs.slice(0, splitPoint));
      if (aiMid.end - aiMid.start >= 1.2) recutSegments.push(aiMid);
      recutSegments.push(...origSegs.slice(splitPoint));
      if (aiEnd.end - aiEnd.start >= 1.2) recutSegments.push(aiEnd);
    } else if (smartRecut && sourceDur >= 10) {
      // 1. HOOK (3.0s): pull showcase climax from ~68% of the video to open with maximum impact!
      const hookStart = Math.max(
        0,
        Math.min(sourceDur - 3.2, sourceDur * 0.68),
      );
      recutSegments.push({
        src: "orig",
        start: Number(hookStart.toFixed(2)),
        end: Number(Math.min(sourceDur, hookStart + 3.0).toFixed(2)),
        angle: "hook",
      });

      // 2. Partition full video into 9..11 snappy slices, skip dead edges, then interleave odd/even slices for a fresh timeline!
      const sliceCount = Math.min(11, Math.max(6, Math.round(sourceDur / 3.8)));
      const usableSpan = Math.max(4, sourceDur - 1.0);
      const sliceLen = usableSpan / sliceCount;
      const rawSlices: { start: number; end: number }[] = [];
      for (let i = 0; i < sliceCount; i++) {
        const s = 0.4 + i * sliceLen;
        const dur = Math.min(sliceLen * 0.86, 3.4); // trim 14% dead transition between shots
        if (s + dur <= sourceDur) {
          rawSlices.push({
            start: Number(s.toFixed(2)),
            end: Number((s + dur).toFixed(2)),
          });
        }
      }
      // Interleave order: [1, 3, 0, 5, 2, 7, 4, 9, 6, 8, ...] so timeline is completely reshaped!
      const reordered: { start: number; end: number }[] = [];
      const odd = rawSlices.filter((_, idx) => idx % 2 === 1);
      const even = rawSlices.filter((_, idx) => idx % 2 === 0);
      const maxLen = Math.max(odd.length, even.length);
      for (let i = 0; i < maxLen; i++) {
        if (odd[i]) reordered.push(odd[i]);
        if (even[i]) reordered.push(even[i]);
      }

      const angleCycle: RecutSegment["angle"][] = [
        "left",
        "wide",
        "right",
        "center",
      ];
      reordered.slice(0, 7).forEach((seg, idx) => {
        recutSegments.push({
          src: "orig",
          ...seg,
          angle: angleCycle[idx % angleCycle.length],
        });
      });
    }

    let targetDur =
      recutSegments.length > 0
        ? Math.max(
            3,
            recutSegments.reduce(
              (sum, s) => sum + (s.end - s.start) / videoSpeedFactor,
              0,
            ),
          )
        : Math.max(3, sourceDur / videoSpeedFactor);

    // 1. Extract low-bitrate audio MP3 + 6 evenly spaced keyframes for Gemini analysis
    let audioBuf: Buffer | null = null;
    if (media.hasAudio) {
      const tmpAudio = path.join(os.tmpdir(), `mkt-loc-aud-${id}.mp3`);
      tempFiles.push(tmpAudio);
      await execFileAsync(
        ffmpegBin,
        [
          "-v",
          "error",
          "-y",
          "-i",
          inputPath,
          "-t",
          String(targetDur),
          "-vn",
          "-ac",
          "1",
          "-ar",
          "16000",
          "-b:a",
          "32k",
          tmpAudio,
        ],
        { timeout: 25_000 },
      ).catch(() => {});
      if (existsSync(tmpAudio)) {
        audioBuf = await readFile(tmpAudio);
      }
    }

    const sampleCount = Math.min(14, Math.max(8, Math.round(targetDur / 4)));
    const frameBuffers: { timeSec: number; data: Buffer }[] = [];
    for (let i = 0; i < sampleCount; i++) {
      const t = Number(
        Math.min(
          targetDur - 0.3,
          ((i + 0.5) / sampleCount) * targetDur,
        ).toFixed(2),
      );
      const framePath = path.join(os.tmpdir(), `mkt-loc-f-${id}-${i}.jpg`);
      tempFiles.push(framePath);
      try {
        await execFileAsync(
          ffmpegBin,
          [
            "-v",
            "error",
            "-y",
            "-ss",
            String(Math.max(0, t)),
            "-i",
            inputPath,
            "-frames:v",
            "1",
            "-vf",
            "scale=360:-2",
            "-q:v",
            "6",
            framePath,
          ],
          { timeout: 10_000 },
        );
        if (existsSync(framePath)) {
          frameBuffers.push({ timeSec: t, data: await readFile(framePath) });
        }
      } catch {
        // skip failed frame
      }
    }

    // 2. Run Gemini Multimodal (translate audio + smart content-based trim < 60s if needed) AND Apple Vision OCR IN PARALLEL!
    const [plan, visionBands] = await Promise.all([
      analyzeChineseVideoWithGemini({
        audioBuf,
        frameBuffers,
        durationSec: targetDur,
        fileNameHint,
        autoTrimUnderSec: needsContentTrim ? autoTrimUnderSec : 0,
      }),
      detectChineseBandsWithAppleVision({
        ffmpegBin,
        inputPath,
        targetDur: sourceDur,
        id,
        tempFiles,
      }),
    ]);

    if (
      needsContentTrim &&
      recutSegments.length === 0 &&
      plan.recommendedEndSec &&
      plan.recommendedEndSec > 15 &&
      plan.recommendedEndSec < sourceDur
    ) {
      sourceDur = plan.recommendedEndSec;
      targetDur = Math.max(3, sourceDur / videoSpeedFactor);
    }

    // Prefer pixel-exact Apple Vision OCR boxes whenever available!
    const activeBands =
      visionBands !== null ? visionBands : plan.chineseTextBands;
    const usedExactOcr = visionBands !== null;

    let finalNarration = customNarration || plan.vietnameseNarration;

    // 3. Generate Vietnamese Voiceover
    //    - Preferred: Scene-Synced Timestamped Dubbing (each segment placed at its exact scene timestamp!)
    //    - Fallback: Single-block voiceover when user provides customNarration or recut rearranges scenes.
    const tmpVoice = path.join(os.tmpdir(), `mkt-loc-vo-${id}.mp3`);
    const tmpVoiceWav = path.join(os.tmpdir(), `mkt-loc-vo-${id}.wav`);
    tempFiles.push(tmpVoice, tmpVoiceWav);

    const decodeBufToExactWav = async (
      audioBufIn: Buffer,
      mp3Out: string,
      wavOut: string,
    ): Promise<number> => {
      await writeFile(mp3Out, audioBufIn);
      await execFileAsync(
        ffmpegBin,
        [
          "-v",
          "error",
          "-y",
          "-i",
          mp3Out,
          "-af",
          "silenceremove=start_periods=1:start_duration=0.02:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_duration=0.02:start_threshold=-45dB,areverse",
          "-ar",
          "44100",
          "-ac",
          "2",
          "-c:a",
          "pcm_s16le",
          wavOut,
        ],
        { timeout: 20_000 },
      );
      const wavStat = await readFile(wavOut);
      // 44100 Hz * 2 channels * 2 bytes/sample = 176400 bytes/sec (100% exact, zero MP3 VBR estimate error!)
      return Math.max(0, (wavStat.length - 44) / 176400);
    };

    const sortedRaw =
      !customNarration &&
      recutSegments.length === 0 &&
      Array.isArray(plan.narrationSegments) &&
      plan.narrationSegments.length >= 2
        ? plan.narrationSegments
            .map((s) => ({
              scaledStart: Math.max(0, s.startSec / videoSpeedFactor),
              scaledEnd: Math.min(targetDur, s.endSec / videoSpeedFactor),
              text: s.text.trim(),
            }))
            .filter(
              (s) => s.scaledStart < targetDur - 0.5 && s.text.length > 0,
            )
            .sort((a, b) => a.scaledStart - b.scaledStart)
        : [];

    // Merge tiny adjacent segments (< 4s) into clean ~6-9s scene blocks so Vibi queue
    // only gets 4-7 calls (2x faster, zero timeout drops, smoother speech flow!)
    const rawSegments: typeof sortedRaw = [];
    for (const seg of sortedRaw) {
      const prev = rawSegments[rawSegments.length - 1];
      if (
        prev &&
        seg.scaledStart - prev.scaledEnd <= 1.2 &&
        prev.scaledEnd - prev.scaledStart < 4.5 &&
        seg.scaledEnd - prev.scaledStart <= 10.5
      ) {
        prev.scaledEnd = Math.max(prev.scaledEnd, seg.scaledEnd);
        prev.text = `${prev.text.replace(/[.,;!?]*$/, ".")} ${seg.text}`;
      } else {
        rawSegments.push({ ...seg });
      }
    }

    let voiceResult: Awaited<ReturnType<typeof generateSmartVietnameseVoice>> | null =
      null;
    let usedProvider = "unknown";
    let audioFilter = "adelay=200|200,apad,volume=1.15";
    let timedSubs: SubtitleLine[] = [];
    let usedSyncedSegments = false;

    if (rawSegments.length >= 2) {
      type RenderedSeg = {
        scaledStart: number;
        scaledEnd: number;
        text: string;
        wavPath: string;
        rawDur: number;
      };
      const rendered: RenderedSeg[] = [];
      // Generate TTS in batches of 2 with generous 90s timeout so Vibi never drops a segment!
      for (let i = 0; i < rawSegments.length; i += 2) {
        const batch = rawSegments.slice(i, i + 2);
        const batchRes = await Promise.all(
          batch.map(async (seg, bIdx) => {
            const idx = i + bIdx;
            try {
              const vr = await generateSmartVietnameseVoice(seg.text, {
                provider: voiceProvider,
                timeoutMs: 90_000,
                fallbackGoogle: true,
              });
              if (!voiceResult) {
                voiceResult = vr;
                usedProvider = vr.providerUsed;
              }
              const segMp3 = path.join(
                os.tmpdir(),
                `mkt-loc-seg-${id}-${idx}.mp3`,
              );
              const segWav = path.join(
                os.tmpdir(),
                `mkt-loc-seg-${id}-${idx}.wav`,
              );
              tempFiles.push(segMp3, segWav);
              const rawDur = await decodeBufToExactWav(
                vr.audio,
                segMp3,
                segWav,
              );
              if (rawDur > 0.15) {
                return {
                  scaledStart: seg.scaledStart,
                  scaledEnd: seg.scaledEnd,
                  text: seg.text,
                  wavPath: segWav,
                  rawDur,
                };
              }
            } catch {
              // skip failed segment
            }
            return null;
          }),
        );
        for (const item of batchRes) {
          if (item) rendered.push(item);
        }
      }

      if (rendered.length >= 2) {
        rendered.sort((a, b) => a.scaledStart - b.scaledStart);
        type PlacedSeg = RenderedSeg & {
          actualStart: number;
          actualDur: number;
          tempo: number;
        };
        const placed: PlacedSeg[] = [];
        let cursorSec = 0;
        for (let i = 0; i < rendered.length; i++) {
          const seg = rendered[i];
          // Keep scene alignment while capping dead silence between segments to <= 0.45s
          const maxStart = i === 0 ? Math.min(0.25, seg.scaledStart) : cursorSec + 0.45;
          const actualStart = Math.min(Math.max(cursorSec, seg.scaledStart), maxStart);
          if (actualStart >= targetDur - 0.35) break;
          const nextStart =
            i + 1 < rendered.length
              ? Math.min(targetDur, rendered[i + 1].scaledStart)
              : targetDur;
          const slotDur = Math.max(
            0.7,
            Math.min(targetDur - actualStart, nextStart - actualStart - 0.08),
          );
          // Target 1.16x; if a segment is slightly shorter than its scene slot, relax gently
          // down to 1.04x so it fills the scene naturally without awkward dead air!
          const neededTempo = seg.rawDur / slotDur;
          const tempo =
            neededTempo >= 1.16
              ? Math.min(1.3, neededTempo)
              : Math.max(1.04, Math.min(1.16, neededTempo));
          const actualDur = Math.min(
            targetDur - actualStart,
            seg.rawDur / tempo,
          );
          placed.push({ ...seg, actualStart, actualDur, tempo });
          cursorSec = actualStart + actualDur + 0.08;
        }

        if (placed.length >= 2) {
          const mixInputs: string[] = [
            "-f",
            "lavfi",
            "-t",
            targetDur.toFixed(2),
            "-i",
            "anullsrc=r=44100:cl=stereo",
          ];
          const mixFilters: string[] = [];
          const mixLabels: string[] = ["[0:a]"];
          placed.forEach((p, idx) => {
            mixInputs.push("-i", p.wavPath);
            const delayMs = Math.max(0, Math.round(p.actualStart * 1000));
            const tempoPart =
              Math.abs(p.tempo - 1.0) > 0.01
                ? `atempo=${p.tempo.toFixed(3)},`
                : "";
            const lbl = `[sg${idx}]`;
            mixFilters.push(
              `[${idx + 1}:a]${tempoPart}adelay=${delayMs}|${delayMs}${lbl}`,
            );
            mixLabels.push(lbl);
          });
          mixFilters.push(
            `${mixLabels.join("")}amix=inputs=${mixLabels.length}:duration=first:dropout_transition=0:normalize=0[aout]`,
          );

          await execFileAsync(
            ffmpegBin,
            [
              "-v",
              "error",
              "-y",
              ...mixInputs,
              "-filter_complex",
              mixFilters.join(";"),
              "-map",
              "[aout]",
              "-t",
              targetDur.toFixed(2),
              "-ar",
              "44100",
              "-ac",
              "2",
              "-c:a",
              "pcm_s16le",
              tmpVoiceWav,
            ],
            { timeout: 45_000 },
          );

          usedSyncedSegments = true;
          audioFilter = "apad,volume=1.15";
          finalNarration = placed.map((p) => p.text).join(" ");
          timedSubs = placed.flatMap((p) =>
            buildTimedSubtitlesFromNarration(p.text, p.actualStart, p.actualDur),
          );
          console.log(
            `[localize] scene-synced raw=${rawSegments.length} rendered=${rendered.length} placed=${placed.length} provider=${usedProvider} targetDur=${targetDur.toFixed(1)}s words=${finalNarration.trim().split(/\s+/).length}`,
          );
        }
      }
    }

    if (!usedSyncedSegments) {
      voiceResult = await generateSmartVietnameseVoice(finalNarration, {
        provider: voiceProvider,
        timeoutMs: 90_000,
        fallbackGoogle: true,
      });

      const voiceDur = await decodeBufToExactWav(
        voiceResult.audio,
        tmpVoice,
        tmpVoiceWav,
      );

      // 4. Compute EXACT audio tempo (base 1.16x for natural snappy TikTok/Reels KOC pacing) so subtitles match 1:1!
      let audioStartSec = 0.2;
      let appliedTempo = 1.16;
      audioFilter = "adelay=200|200,atempo=1.160,apad,volume=1.15";
      if (voiceDur && targetDur) {
        const usable = Math.max(2, targetDur - 0.3);
        const speededDur = voiceDur / 1.16;
        if (speededDur > usable) {
          appliedTempo = Math.min(1.3, Math.max(1.16, voiceDur / usable));
          audioStartSec = 0.0;
          audioFilter = `atempo=${appliedTempo.toFixed(3)},apad,volume=1.15`;
        } else {
          appliedTempo = 1.16;
          audioStartSec = 0.2;
          audioFilter = `adelay=200|200,atempo=${appliedTempo.toFixed(3)},apad,volume=1.15`;
        }
      }
      const actualSpokenDurSec = voiceDur
        ? Math.min(targetDur - audioStartSec, voiceDur / appliedTempo)
        : Math.max(2, targetDur - audioStartSec);

      console.log(
        `[localize] single-block targetDur=${targetDur.toFixed(1)}s voiceDur=${voiceDur.toFixed(1)}s words=${finalNarration.trim().split(/\s+/).length} appliedTempo=${appliedTempo.toFixed(3)} actualSpoken=${actualSpokenDurSec.toFixed(1)}s`,
      );

      timedSubs = buildTimedSubtitlesFromNarration(
        finalNarration,
        audioStartSec,
        actualSpokenDurSec,
      );
    }

    if (!voiceResult) {
      voiceResult = await generateSmartVietnameseVoice(finalNarration, {
        provider: voiceProvider,
        timeoutMs: 90_000,
        fallbackGoogle: true,
      });
    }

    // 5. Build ASS Vietnamese subtitle file synced 1:1 to exact voice timeline
    const primaryBand = activeBands[0];
    const subtitleCenterYPct = primaryBand
      ? (primaryBand.yStartPct + primaryBand.yEndPct) / 2
      : 78;
    const assContent = generateAssFile({
      width: 720,
      height: 1280,
      subtitles: timedSubs,
      subtitleCenterYPct: reviewFrame ? 83 : subtitleCenterYPct,
      topHookTitle: reviewFrame ? plan.hookTitle : undefined,
      studioMode: reviewFrame,
      totalDurationSec: targetDur,
    });
    const tmpAss = path.join(os.tmpdir(), `mkt-loc-sub-${id}.ass`);
    tempFiles.push(tmpAss);
    await writeFile(tmpAss, assContent, "utf8");

    // 6. Build FFmpeg filter_complex at TRUE Full HD 1080x1920 (required for Facebook Reels HD tier!)
    //    - Scale/crop to crisp 1080x1920 9:16 using Lanczos
    //    - Apply timed Gaussian Blur + frosted dark pill over EVERY detected Chinese text band
    //    - Overlay crisp Vietnamese ASS subtitles on top (libass renders vector fonts at native 1080x1920!)
    //    - Sync Vietnamese narration audio to video duration (original Chinese audio 100% muted!)
    const OUT_W = 1080;
    const OUT_H = 1920;
    const filterParts: string[] = [
      `[0:v]scale=${OUT_W}:${OUT_H}:flags=lanczos:force_original_aspect_ratio=increase,crop=${OUT_W}:${OUT_H},fps=30,format=yuv420p,setsar=1[vbase]`,
    ];
    let currentVideoLabel = "[vbase]";

    activeBands.forEach((band, idx) => {
      // Exact pixel bounding box from Apple Vision OCR (full width across detected text + generous horizontal margin, tight exact vertical bounds!)
      const xLeft = usedExactOcr ? Math.max(2, (band.xStartPct ?? 4) - 4) : 4;
      const xRight = usedExactOcr ? Math.min(98, (band.xEndPct ?? 96) + 4) : 96;
      const bx = Math.round((OUT_W * xLeft) / 100);
      const bw = Math.max(
        240,
        Math.min(OUT_W - bx, Math.round((OUT_W * (xRight - xLeft)) / 100)),
      );

      const yTop = Math.max(0, band.yStartPct - (usedExactOcr ? 0.6 : 1.0));
      const yBot = Math.min(100, band.yEndPct + (usedExactOcr ? 0.6 : 1.0));
      const by = Math.round((OUT_H * yTop) / 100);
      const bh = Math.max(
        72,
        Math.min(OUT_H - by, Math.round((OUT_H * (yBot - yTop)) / 100)),
      );
      const sT = Math.max(0, band.startSec ?? 0).toFixed(2);
      const eT = Math.min(sourceDur, band.endSec ?? sourceDur).toFixed(2);
      const enableExpr = `between(t,${sT},${eT})`;

      const baseTag = `vb${idx}`;
      const srcTag = `vs${idx}`;
      const blurTag = `vbl${idx}`;
      const nextTag = `vo${idx}`;

      filterParts.push(
        `${currentVideoLabel}split[${baseTag}][${srcTag}]`,
        `[${srcTag}]crop=${bw}:${bh}:${bx}:${by},gblur=sigma=30,drawbox=x=0:y=0:w=iw:h=ih:color=black@0.32:t=fill[${blurTag}]`,
        `[${baseTag}][${blurTag}]overlay=${bx}:${by}:enable='${enableExpr}'[${nextTag}]`,
      );
      currentVideoLabel = `[${nextTag}]`;
    });

    // Determine FFmpeg input indices dynamically: 0=video, 1=voice, optional aiClip, optional bgm, optional logo
    let nextInputIdx = 2;
    const aiInputIdx = aiClipPath ? nextInputIdx++ : -1;
    const bgmInputIdx = bgmPath ? nextInputIdx++ : -1;
    const logoInputIdx = activeLogoPath ? nextInputIdx++ : -1;

    // Apply visual differentiation AFTER Chinese text is cleanly blurred!
    if (recutSegments.length > 0) {
      const origSegIndices = recutSegments
        .map((s, idx) => (s.src === "orig" ? idx : -1))
        .filter((idx) => idx >= 0);
      const aiSegIndices = recutSegments
        .map((s, idx) => (s.src === "ai" ? idx : -1))
        .filter((idx) => idx >= 0);

      if (origSegIndices.length === 1) {
        filterParts.push(
          `${currentVideoLabel}copy[vrc_s${origSegIndices[0]}]`,
        );
      } else if (origSegIndices.length > 1) {
        const splitOuts = origSegIndices.map((i) => `[vrc_s${i}]`).join("");
        filterParts.push(
          `${currentVideoLabel}split=${origSegIndices.length}${splitOuts}`,
        );
      }

      if (aiSegIndices.length > 0 && aiInputIdx >= 0) {
        filterParts.push(
          `[${aiInputIdx}:v]scale=1080:1920:flags=lanczos:force_original_aspect_ratio=increase,crop=1080:1920,fps=30,format=yuv420p,setsar=1[vai_base]`,
        );
        if (aiSegIndices.length === 1) {
          filterParts.push(`[vai_base]copy[vrc_s${aiSegIndices[0]}]`);
        } else {
          const aiSplits = aiSegIndices.map((i) => `[vrc_s${i}]`).join("");
          filterParts.push(
            `[vai_base]split=${aiSegIndices.length}${aiSplits}`,
          );
        }
      }

      const angleFilterMap: Record<string, string> = {
        hook: "scale=1274:2268,crop=1080:1920:(iw-1080)/2:(ih-1920)/2,setsar=1",
        wide: "scale=1146:2038,crop=1080:1920:(iw-1080)/2:(ih-1920)/2,setsar=1",
        left: "scale=1380:2454,crop=1080:1920:72:225,setsar=1",
        right: "scale=1380:2454,crop=1080:1920:228:285,setsar=1",
        center: "scale=1336:2374,crop=1080:1920:(iw-1080)/2:(ih-1920)/2,setsar=1",
      };
      const concatInputs: string[] = [];
      recutSegments.forEach((seg, idx) => {
        const angleFilter =
          seg.src === "ai"
            ? "setsar=1"
            : angleFilterMap[seg.angle] || angleFilterMap.wide;
        const speedDiv = seg.src === "ai" ? "1.000" : videoSpeedFactor.toFixed(3);
        filterParts.push(
          `[vrc_s${idx}]trim=start=${seg.start}:end=${seg.end},setpts=(PTS-STARTPTS)/${speedDiv},${angleFilter}[vrc_c${idx}]`,
        );
        concatInputs.push(`[vrc_c${idx}]`);
      });
      filterParts.push(
        `${concatInputs.join("")}concat=n=${recutSegments.length}:v=1:a=0[vrecut]`,
      );
      currentVideoLabel = "[vrecut]";
    }

    const remixChain: string[] = [];
    if (zoomSpeed && recutSegments.length === 0) {
      remixChain.push(`setpts=PTS/${videoSpeedFactor.toFixed(3)}`);
      remixChain.push(`scale=1168:2074:flags=lanczos,crop=1080:1920:(iw-1080)/2:(ih-1920)/2`);
    }
    if (colorGrade) {
      remixChain.push(
        `eq=contrast=1.06:brightness=0.02:saturation=1.18,unsharp=5:5:0.45:5:5:0.0`,
      );
    }
    if (mirror) {
      remixChain.push(`hflip`);
    }
    if (remixChain.length > 0) {
      filterParts.push(`${currentVideoLabel}${remixChain.join(",")}[vremixed]`);
      currentVideoLabel = "[vremixed]";
    }

    // Optional Branded Studio Layout: signature dark charcoal canvas + warm orange-gold framed video window + live progress bar + top brand header!
    if (reviewFrame) {
      filterParts.push(
        `${currentVideoLabel}split[vfbg_src][vffg_src]`,
        `[vfbg_src]gblur=sigma=55,eq=brightness=-0.42:contrast=0.9:saturation=0.7,drawbox=x=0:y=0:w=1080:h=348:color=0x0D0E12@0.88:t=fill,drawbox=x=0:y=1458:w=1080:h=462:color=0x0D0E12@0.92:t=fill,drawbox=x=36:y=1467:w=1008:h=9:color=0xFFFFFF@0.15:t=fill[vfbg]`,
        `[vffg_src]scale=998:1094:flags=lanczos:force_original_aspect_ratio=increase,crop=998:1094,setsar=1,pad=1008:1104:5:5:color=0xFF8C24[vffg]`,
        `[vfbg][vffg]overlay=36:351[vframed_base]`,
        `color=c=0xFF8C24:s=1008x9:r=30:d=${targetDur.toFixed(2)}[vpbar]`,
        `[vframed_base][vpbar]overlay=x='36-1008+1008*min(1,t/${Math.max(1, targetDur).toFixed(2)})':y=1467:shortest=1[vframed_pbar]`,
        `[vframed_pbar]drawbox=x=0:y=1464:w=36:h=15:color=0x0D0E12@1.0:t=fill[vframed]`,
      );
      currentVideoLabel = "[vframed]";
    }

    // Optional channel brand logo badge (top-left in Studio Mode next to channel title; top-right in full-bleed mode)
    if (activeLogoPath && logoInputIdx >= 0) {
      if (reviewFrame) {
        filterParts.push(
          `[${logoInputIdx}:v]scale=204:-1,format=rgba[vlogo]`,
          `${currentVideoLabel}[vlogo]overlay=42:39[vbranded]`,
        );
      } else {
        filterParts.push(
          `[${logoInputIdx}:v]scale=220:-1,format=rgba,colorchannelmixer=aa=0.95[vlogo]`,
          `${currentVideoLabel}[vlogo]overlay=W-w-32:38[vbranded]`,
        );
      }
      currentVideoLabel = "[vbranded]";
    }

    // Escape path for libass filter — ALWAYS burned LAST so Vietnamese text is never flipped/cropped!
    const escapedAssPath = tmpAss.replace(/\\/g, "/").replace(/:/g, "\\:");
    filterParts.push(`${currentVideoLabel}ass='${escapedAssPath}'[vfinal]`);

    if (bgmPath && bgmInputIdx >= 0) {
      const fadeOutStart = Math.max(0.5, targetDur - 1.5).toFixed(2);
      filterParts.push(`[1:a]${audioFilter}[avoice]`);
      filterParts.push(
        `[${bgmInputIdx}:a]atrim=0:${targetDur.toFixed(2)},asetpts=PTS-STARTPTS,volume=0.14,afade=t=in:st=0:d=0.6,afade=t=out:st=${fadeOutStart}:d=1.4[abgm]`,
      );
      filterParts.push(
        `[avoice][abgm]amix=inputs=2:duration=first:dropout_transition=0:normalize=0[afinal]`,
      );
    } else {
      filterParts.push(`[1:a]${audioFilter}[afinal]`);
    }

    const tmpOut = path.join(os.tmpdir(), `mkt-loc-out-${id}.mp4`);
    tempFiles.push(tmpOut);

    const ffmpegInputs = [
      "-i",
      inputPath,
      "-i",
      tmpVoiceWav,
      ...(aiClipPath ? ["-i", aiClipPath] : []),
      ...(bgmPath ? ["-stream_loop", "-1", "-i", bgmPath] : []),
      ...(activeLogoPath ? ["-i", activeLogoPath] : []),
    ];

    await execFileAsync(
      ffmpegBin,
      [
        "-v",
        "error",
        "-y",
        ...ffmpegInputs,
        "-t",
        String(targetDur),
        "-filter_complex",
        filterParts.join(";"),
        "-map",
        "[vfinal]",
        "-map",
        "[afinal]",
        "-c:v",
        "libx264",
        "-profile:v",
        "high",
        "-level",
        "4.2",
        "-crf",
        "17",
        "-preset",
        "medium",
        "-pix_fmt",
        "yuv420p",
        "-color_primaries",
        "bt709",
        "-color_trc",
        "bt709",
        "-colorspace",
        "bt709",
        "-c:a",
        "aac",
        "-b:a",
        "192k",
        "-shortest",
        "-movflags",
        "+faststart",
        "-map_metadata",
        "-1",
        tmpOut,
      ],
      { timeout: 120_000, maxBuffer: 512 * 1024 },
    );

    const outBuf = await readFile(tmpOut);

    // Optional: save directly to public/vids-output/ for instant local preview/download
    let savedPublicUrl = "";
    if (saveToPublicName) {
      const cleanName = saveToPublicName.replace(/[^a-zA-Z0-9._-]/g, "_");
      const outDir = path.join(process.cwd(), "public", "vids-output");
      const { mkdir } = await import("node:fs/promises");
      await mkdir(outDir, { recursive: true });
      await writeFile(path.join(outDir, cleanName), outBuf);
      savedPublicUrl = `/vids-output/${cleanName}`;
    }

    return new NextResponse(new Uint8Array(outBuf), {
      status: 200,
      headers: {
        ...VIDEO_CORS_HEADERS,
        "Content-Type": "video/mp4",
        "Cache-Control": "no-store",
        "X-Voice-Status": encodeURIComponent(
          `merged-${voiceResult.providerUsed}`,
        ),
        "X-Localize-Title": encodeURIComponent(plan.hookTitle.slice(0, 120)),
        "X-Localize-Narration": encodeURIComponent(
          finalNarration.slice(0, 2000),
        ),
        "X-Localize-Blur-Bands": String(activeBands.length),
        "X-Localize-Ocr": usedExactOcr ? "apple-vision" : "gemini-fallback",
        "X-Localize-Duration": String(Math.round(targetDur)),
        ...(bgmUsedName
          ? { "X-Localize-Bgm": encodeURIComponent(bgmUsedName) }
          : {}),
        ...(savedPublicUrl ? { "X-Saved-Public-Url": savedPublicUrl } : {}),
      },
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Lỗi Việt hóa video Trung Quốc.",
      },
      { status: 500, headers: VIDEO_CORS_HEADERS },
    );
  } finally {
    await Promise.all(tempFiles.map((f) => unlink(f).catch(() => {})));
  }
}

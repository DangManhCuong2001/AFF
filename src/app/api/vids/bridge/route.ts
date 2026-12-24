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

async function processFinalVideo(params: {
  inputBuffer: Buffer;
  bottomPercent: number;
  voiceBuffer?: Buffer | null;
}): Promise<Buffer> {
  const { inputBuffer, bottomPercent, voiceBuffer } = params;
  if (bottomPercent <= 0 && !voiceBuffer) return inputBuffer;

  const ffmpegBin = resolveFfmpegBin();
  if (!ffmpegBin) {
    throw new Error("Không tìm thấy binary ffmpeg để cắt viền / ghép giọng đọc.");
  }

  const id = crypto.randomUUID();
  const tmpIn = path.join(os.tmpdir(), `mkt-in-${id}.mp4`);
  const tmpVoice = path.join(os.tmpdir(), `mkt-voice-${id}.mp3`);
  const tmpOut = path.join(os.tmpdir(), `mkt-out-${id}.mp4`);

  try {
    await writeFile(tmpIn, inputBuffer);
    const args: string[] = ["-v", "error", "-y", "-i", tmpIn];

    let audioFilter = "apad";
    let videoHasAudio = false;

    if (voiceBuffer) {
      await writeFile(tmpVoice, voiceBuffer);
      args.push("-i", tmpVoice);

      const [videoInfo, voiceInfo] = await Promise.all([
        probeMediaInfo(ffmpegBin, tmpIn),
        probeMediaInfo(ffmpegBin, tmpVoice),
      ]);

      videoHasAudio = videoInfo.hasAudio;
      const videoDur = videoInfo.durationSec;
      const voiceDur = voiceInfo.durationSec;

      if (videoDur && voiceDur) {
        const usableDur = Math.max(2, videoDur - 0.25);
        if (voiceDur > usableDur) {
          // Speed up smoothly so the ENTIRE narration finishes cleanly before the last frame (never cut off mid-sentence!)
          const ratio = Math.min(1.75, Math.max(1.02, voiceDur / usableDur));
          audioFilter = `atempo=${ratio.toFixed(3)},apad`;
        } else if (voiceDur < usableDur - 0.9) {
          // Gently relax pace (down to 0.86x max so it stays natural) so voice fills almost the entire video
          const ratio = Math.max(0.86, Math.min(0.98, voiceDur / (usableDur - 0.25)));
          audioFilter = `adelay=150|150,atempo=${ratio.toFixed(3)},apad`;
        } else {
          audioFilter = "adelay=150|150,apad";
        }
      } else {
        audioFilter = "adelay=150|150,apad";
      }
    }

    const cropFilter =
      bottomPercent > 0
        ? `crop=iw:trunc(ih*${(1 - bottomPercent / 100).toFixed(4)}/2)*2:0:0`
        : null;

    if (voiceBuffer && videoHasAudio) {
      // Unified filter_complex for both optional crop + mixing 25% original ambient audio + 115% crisp voiceover
      const filterParts: string[] = [];
      let videoMap = "0:v:0";
      if (cropFilter) {
        filterParts.push(`[0:v]${cropFilter}[vout]`);
        videoMap = "[vout]";
      }
      filterParts.push(
        `[0:a]volume=0.25[orig]`,
        `[1:a]${audioFilter},volume=1.15[vo]`,
        `[orig][vo]amix=inputs=2:duration=first:dropout_transition=2:normalize=0[aout]`
      );
      args.push(
        "-filter_complex",
        filterParts.join(";"),
        "-map",
        videoMap,
        "-map",
        "[aout]",
        "-c:v",
        "libx264",
        "-crf",
        "18",
        "-preset",
        "fast",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-b:a",
        "192k",
        "-shortest",
        "-movflags",
        "+faststart",
        tmpOut,
      );
    } else if (voiceBuffer) {
      if (cropFilter) {
        args.push("-vf", cropFilter);
      }
      args.push(
        "-af",
        `${audioFilter},volume=1.15`,
        "-map",
        "0:v:0",
        "-map",
        "1:a:0",
        "-c:v",
        "libx264",
        "-crf",
        "18",
        "-preset",
        "fast",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-b:a",
        "192k",
        "-shortest",
        "-movflags",
        "+faststart",
        tmpOut,
      );
    } else {
      if (cropFilter) {
        args.push("-vf", cropFilter);
      }
      args.push(
        "-map",
        "0:v:0",
        "-map",
        "0:a?",
        "-c:v",
        "libx264",
        "-crf",
        "18",
        "-preset",
        "fast",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "copy",
        "-movflags",
        "+faststart",
        tmpOut,
      );
    }

    await execFileAsync(ffmpegBin, args, {
      timeout: 55_000,
      maxBuffer: 256 * 1024,
    });
    return await readFile(tmpOut);
  } finally {
    await unlink(tmpIn).catch(() => {});
    await unlink(tmpVoice).catch(() => {});
    await unlink(tmpOut).catch(() => {});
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
): Promise<{
  prompt: string;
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

  const baseTemplatePrefix = `Create a vertical video (9:16 aspect ratio) using ${imgPhrase} to showcase and demonstrate the product. Leave 20% of the space at the bottom of the frame empty. The video should feature only one person using the product, without revealing their face. Use clean visuals free of any watermarks or text. All actions must be realistic, in real time, and accurately reflect the product's features.`;

  const fallback8s = `${baseTemplatePrefix} The product is ${name}${usp ? `, equipped with ${usp}` : ""}.`;

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return {
      prompt: fallback8s,
      voiceScript: fallbackVoice,
      provider: "default",
      usedVision: false,
    };
  }

  const visionTargets: { imageDataUrl?: string | null; imageUrl?: string | null }[] = [];
  if (Array.isArray(imageInput?.imageDataUrls) && imageInput.imageDataUrls.length > 0) {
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

  const promptReq = `${inlineImages.length > 0 ? `FIRST, carefully inspect the ${inlineImages.length} attached REAL product reference photo(s) (exact shape, colors, materials, controls/display, inner parts, accessories). Only describe physical traits and features that are actually visible or stated in the product info.\n\n` : ""}Generate TWO things for this product:
1) "prompt": A clean, plain-English Google Vids prompt (NO ALL-CAPS headers, NO bullet lists).
   - It MUST START EXACTLY with this proven opening:
     "${baseTemplatePrefix}"
   - Immediately followed by ONLY 1–3 concise, factual English sentences starting with "The product is ..." that describe ONLY the product's physical appearance, build/materials, parts, and key features (e.g., shape, color, capacity, touch-control panel, LED display, removable stainless-steel basket, lid design, presets).
   - STRICTLY DO NOT script or tell the video what actions to perform, DO NOT describe hands opening/lifting/tapping, and DO NOT describe camera angles, room settings, or lighting. ONLY describe the product itself!
2) "voiceScript": A natural Vietnamese KOC review voiceover script (${targetWords}) — casual, honest friend-to-friend tone (NO stiff ad clichés), strictly matching the exact product features shown in the photo(s) and product info, with a clear, complete closing sentence so it never sounds cut off at the end of the ${durationSec}-second video.

Product info:
- Name: ${name}
- Price: ${priceText}
- Description: ${desc}
- Key features: ${usp}

Return valid JSON: { "prompt": "...", "voiceScript": "..." }`;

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
            voiceScript: parsed.voiceScript
              ? String(parsed.voiceScript).trim()
              : fallbackVoice,
            provider: inlineImages.length > 0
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
            inputBuffer: rawBuf,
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
      const durationSec = Number(body.durationSec) || 15;
      const storyMode =
        body.storyMode === "single_stage" ? "single_stage" : "realistic_cut";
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
      );
      return NextResponse.json({
        basePrompt: base.prompt,
        expandedPrompt: expandPromptForLongDuration(base.prompt, durationSec),
        voiceScript: base.voiceScript,
        durationSec,
        provider: base.provider,
        usedVision: base.usedVision,
        vibiConfigured: Boolean(process.env.VIBI_API_KEY?.trim()),
      });
    }

    // Download clip from Bridge + trim bottom edge + merge CapCut Vietnamese voiceover in one ffmpeg pass
    if (body.action === "finalize-clip") {
      const jobId = String(body.jobId || "");
      const rawCrop = Number(body.cropBottom ?? 12);
      const cropBottom = ALLOWED_CROPS.has(rawCrop) ? rawCrop : 12;
      const voiceScript = String(body.voiceScript || "").trim();
      const enableVoice = body.enableVoice !== false;

      if (!jobId) {
        return NextResponse.json({ error: "MISSING_JOB_ID" }, { status: 400 });
      }

      const clipRes = await callBridge(
        token,
        `/clips/${encodeURIComponent(jobId)}.mp4`,
      );
      if (!clipRes.ok) {
        return NextResponse.json(
          { error: "CLIP_DOWNLOAD_FAILED" },
          { status: 502 },
        );
      }
      const rawBuf = Buffer.from(await clipRes.arrayBuffer());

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

      let finalBuf: Buffer = rawBuf;
      let ffmpegStatus = "ok";
      try {
        finalBuf = await processFinalVideo({
          inputBuffer: rawBuf,
          bottomPercent: cropBottom,
          voiceBuffer: voiceBuf,
        });
      } catch (err) {
        ffmpegStatus = `fallback-raw: ${err instanceof Error ? err.message : "ffmpeg failed"}`;
        finalBuf = rawBuf;
      }

      return new NextResponse(new Uint8Array(finalBuf), {
        status: 200,
        headers: {
          "Content-Type": "video/mp4",
          "Cache-Control": "no-store",
          "X-Crop-Bottom": String(cropBottom),
          "X-Voice-Status": encodeURIComponent(voiceStatus.slice(0, 180)),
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

      const bridgePrompt = expandPromptForLongDuration(
        String(body.prompt || ""),
        durationSec,
      );

      const multiImages = Array.isArray(body.images)
        ? body.images.filter((x: unknown) => typeof x === "string" && x.startsWith("data:image/"))
        : [];
      const useMulti = multiImages.length === 3;

      const res = await callBridge(token, "/jobs", {
        kind: "generate",
        engine: useMulti ? "fashion-ingredients" : "create-ui",
        ...(useMulti ? { images: multiImages } : { image: multiImages[0] || body.image }),
        prompt: bridgePrompt,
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

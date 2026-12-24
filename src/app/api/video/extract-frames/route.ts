import { NextRequest, NextResponse } from "next/server";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { existsSync } from "node:fs";
import { readFile, unlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import ffmpegStaticImport from "ffmpeg-static";

const execFileAsync = promisify(execFile);

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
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

async function probeDuration(ffmpegBin: string, filePath: string): Promise<number> {
  try {
    await execFileAsync(ffmpegBin, ["-i", filePath], { timeout: 10_000 });
    return 15;
  } catch (err: unknown) {
    const stderr = String((err as { stderr?: string })?.stderr || "");
    const m = stderr.match(/Duration:\s*(\d{2}):(\d{2}):(\d{2}\.\d+)/);
    return m
      ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3])
      : 15;
  }
}

export async function POST(req: NextRequest) {
  const ffmpegBin = resolveFfmpegBin();
  if (!ffmpegBin) {
    return NextResponse.json(
      { error: "Chưa tìm thấy binary ffmpeg trên máy." },
      { status: 500, headers: CORS_HEADERS },
    );
  }

  const tempFiles: string[] = [];
  try {
    const form = await req.formData();
    const file = form.get("file");
    const localPublicPath = String(form.get("localPublicPath") || "").trim();

    let inputPath = "";
    let fileNameHint = "product";
    const id = crypto.randomUUID().slice(0, 8);

    if (file instanceof File && file.size > 500) {
      fileNameHint = file.name;
      inputPath = path.join(os.tmpdir(), `mkt-ext-in-${id}.mp4`);
      await writeFile(inputPath, Buffer.from(await file.arrayBuffer()));
      tempFiles.push(inputPath);
    } else if (localPublicPath) {
      const safeRel = localPublicPath.replace(/^\/+/, "");
      const resolved = path.resolve(process.cwd(), "public", safeRel);
      const allowedRoot = path.resolve(process.cwd(), "public", "vids-input");
      if (!resolved.startsWith(allowedRoot) || !existsSync(resolved)) {
        return NextResponse.json(
          { error: "Không tìm thấy file video nguồn." },
          { status: 400, headers: CORS_HEADERS },
        );
      }
      inputPath = resolved;
      fileNameHint = path.basename(resolved);
    } else {
      return NextResponse.json(
        { error: "Vui lòng chọn file video gốc trước." },
        { status: 400, headers: CORS_HEADERS },
      );
    }

    const durationSec = await probeDuration(ffmpegBin, inputPath);
    // Pick 3 clean showcase timestamps (25%, 52%, 74%) and crop off bottom 24% to exclude Chinese subtitles!
    const fractions = [0.25, 0.52, 0.74];
    const frames: string[] = [];
    const inlineImages: { mimeType: string; data: string }[] = [];

    for (let i = 0; i < fractions.length; i++) {
      const t = Math.max(0.5, Math.min(durationSec - 0.5, durationSec * fractions[i]));
      const outFrame = path.join(os.tmpdir(), `mkt-ext-f-${id}-${i}.jpg`);
      tempFiles.push(outFrame);
      await execFileAsync(
        ffmpegBin,
        [
          "-v",
          "error",
          "-y",
          "-ss",
          t.toFixed(2),
          "-i",
          inputPath,
          "-frames:v",
          "1",
          "-vf",
          "crop=iw:ih*0.76:0:0,scale=720:-2",
          "-q:v",
          "3",
          outFrame,
        ],
        { timeout: 15_000 },
      );
      if (existsSync(outFrame)) {
        const buf = await readFile(outFrame);
        const b64 = buf.toString("base64");
        frames.push(`data:image/jpeg;base64,${b64}`);
        inlineImages.push({ mimeType: "image/jpeg", data: b64 });
      }
    }

    if (frames.length === 0) {
      throw new Error("Không trích xuất được khung hình từ video.");
    }

    const baseTemplatePrefix = `Create a vertical video (9:16 aspect ratio) using ${frames.length} images to showcase and demonstrate the product. Leave 20% of the space at the bottom of the frame empty. The video should feature only one person using the product, without revealing their face. Use clean visuals free of any watermarks or text. All actions must be realistic, in real time, and accurately reflect the product's features.`;
    let prompt = `${baseTemplatePrefix} The product is a stylish home decor item shown in the reference photos.`;
    let productTitle = fileNameHint.replace(/\.[^.]+$/, "");

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (apiKey && inlineImages.length > 0) {
      const parts: Record<string, unknown>[] = inlineImages.map((img) => ({
        inlineData: img,
      }));
      parts.push({
        text: `Inspect these ${inlineImages.length} real product photos extracted from a video (hint: "${fileNameHint}").
Return STRICT JSON:
{
  "productTitle": "Short Vietnamese product name <= 50 chars",
  "prompt": "Clean plain-English Google Vids prompt"
}
RULES for "prompt":
- MUST start EXACTLY with: "${baseTemplatePrefix}"
- Immediately followed by 1-2 factual English sentences starting with "The product is ..." describing ONLY the product's exact physical appearance, colors, materials, shape, and visible features.
- STRICTLY DO NOT describe hands, actions, camera movements, or text overlays. ONLY describe the product itself.`,
      });

      for (const model of ["gemini-flash-lite-latest", "gemini-flash-latest"]) {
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
              signal: AbortSignal.timeout(20_000),
            },
          );
          if (!res.ok) continue;
          const data = await res.json();
          const txt = data.candidates?.[0]?.content?.parts?.[0]?.text;
          if (txt) {
            const parsed = JSON.parse(txt);
            if (parsed.prompt) prompt = String(parsed.prompt).trim();
            if (parsed.productTitle) productTitle = String(parsed.productTitle).trim();
            break;
          }
        } catch {
          continue;
        }
      }
    }

    return NextResponse.json(
      { frames, prompt, productTitle },
      { headers: CORS_HEADERS },
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi trích khung hình sản phẩm." },
      { status: 500, headers: CORS_HEADERS },
    );
  } finally {
    await Promise.all(tempFiles.map((f) => unlink(f).catch(() => {})));
  }
}

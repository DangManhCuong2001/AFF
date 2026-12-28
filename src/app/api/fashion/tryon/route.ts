import { NextRequest, NextResponse } from "next/server";

export const maxDuration = 60;

const MODELS = [
  "gemini-3.1-flash-image",
  "gemini-3.1-flash-image-preview",
  "gemini-2.5-flash-image",
];

function parseDataUrl(dataUrl: string): { mimeType: string; data: string } | null {
  const m = /^data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=]+)$/.exec(
    dataUrl.trim(),
  );
  if (!m) return null;
  return { mimeType: m[1], data: m[2] };
}

export async function POST(req: NextRequest) {
  try {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      return NextResponse.json(
        { error: "Chưa cấu hình GEMINI_API_KEY trong .env." },
        { status: 400 },
      );
    }

    const body = (await req.json().catch(() => ({}))) as {
      prompt?: string;
      images?: string[];
    };
    const prompt = String(body.prompt || "").trim();
    const rawImages = Array.isArray(body.images) ? body.images : [];
    const inlineParts = rawImages
      .slice(0, 4)
      .map((u) => (typeof u === "string" ? parseDataUrl(u) : null))
      .filter((p): p is { mimeType: string; data: string } => Boolean(p))
      .map((p) => ({ inlineData: p }));

    if (!prompt || inlineParts.length === 0) {
      return NextResponse.json(
        { error: "Thiếu prompt hoặc ảnh đầu vào để ghép thử đồ." },
        { status: 400 },
      );
    }

    const parts = [
      ...inlineParts,
      {
        text: `${prompt}\n\nIMPORTANT: Generate a single crisp, photorealistic vertical 9:16 portrait photograph with exact facial identity from Image 1. No watermarks, no text, no sparkle icons.`,
      },
    ];

    let lastError = "Không tạo được ảnh thử đồ từ Gemini Image API.";

    for (const model of MODELS) {
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              contents: [{ role: "user", parts }],
              generationConfig: {
                responseModalities: ["IMAGE"],
                imageConfig: {
                  aspectRatio: "9:16",
                },
              },
            }),
            signal: AbortSignal.timeout(50_000),
          },
        );
        const data = (await res.json().catch(() => ({}))) as Record<
          string,
          unknown
        >;
        if (!res.ok) {
          const msg = String(
            (data.error as Record<string, unknown> | undefined)?.message ||
              `HTTP ${res.status}`,
          );
          lastError = `${model}: ${msg}`;
          continue;
        }
        const candidates = Array.isArray(data.candidates)
          ? (data.candidates as Array<{
              content?: {
                parts?: Array<{
                  inlineData?: { mimeType?: string; data?: string };
                }>;
              };
            }>)
          : [];
        for (const c of candidates) {
          for (const p of c.content?.parts || []) {
            if (p.inlineData?.data) {
              const mime = p.inlineData.mimeType || "image/png";
              return NextResponse.json({
                ok: true,
                model,
                dataUrl: `data:${mime};base64,${p.inlineData.data}`,
              });
            }
          }
        }
        lastError = `${model}: API không trả về dữ liệu ảnh.`;
      } catch (err) {
        lastError =
          err instanceof Error ? `${model}: ${err.message}` : lastError;
      }
    }

    return NextResponse.json({ error: lastError }, { status: 502 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi tạo ảnh thử đồ." },
      { status: 500 },
    );
  }
}

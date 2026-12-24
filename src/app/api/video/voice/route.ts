import { NextRequest, NextResponse } from "next/server";
import {
  generateSmartVietnameseVoice,
  type MarketallVoiceProvider,
} from "@/lib/audio/vibi";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const scenes: { id: string; voiceText: string }[] = Array.isArray(
      body.scenes,
    )
      ? body.scenes
      : [];

    if (scenes.length === 0) {
      return NextResponse.json(
        { error: "Thiếu danh sách lời thoại các cảnh" },
        { status: 400 },
      );
    }

    const provider: MarketallVoiceProvider =
      body.provider === "google" || body.provider === "elevenlabs"
        ? body.provider
        : "capcut";

    if (provider !== "google" && !process.env.VIBI_API_KEY?.trim()) {
      return NextResponse.json(
        {
          error:
            "Chưa cấu hình VIBI_API_KEY trong .env. Hãy chọn giọng Google VN (siêu nhanh) hoặc thêm key Vibi!",
          missingKey: true,
        },
        { status: 400 },
      );
    }

    const fullText = scenes
      .map((s) => s.voiceText.trim())
      .filter(Boolean)
      .join(" ");

    const result = await generateSmartVietnameseVoice(
      fullText || "Sản phẩm tuyệt vời",
      {
        provider,
        timeoutMs: 110_000,
        fallbackGoogle: body.fallbackGoogle !== false,
      },
    );

    return new NextResponse(new Uint8Array(result.audio), {
      status: 200,
      headers: {
        "Content-Type": "audio/mpeg",
        "X-Voice-Provider": encodeURIComponent(result.providerUsed),
        ...(result.warning
          ? { "X-Voice-Warning": encodeURIComponent(result.warning) }
          : {}),
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi tạo giọng đọc" },
      { status: 500 },
    );
  }
}

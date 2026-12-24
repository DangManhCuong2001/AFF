import { NextRequest, NextResponse } from "next/server";
import { store } from "@/lib/db/store";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const productId = String(body.productId || "");
    const durationSec = Math.max(
      8,
      Math.min(45, Number(body.durationSec) || 15)
    );

    const products = await store.listProducts();
    const product = products.find((p) => p.id === productId);
    const name = product?.name || "sản phẩm gia dụng tiện ích";
    const desc = product?.description || "";
    const usp = (product?.usp || []).join("; ");
    const priceText =
      product && product.price > 0
        ? `chỉ ${product.price.toLocaleString("vi-VN")} đồng`
        : "giá cực kỳ mềm";

    const minWords = Math.round(durationSec * 3.8);
    const maxWords = Math.round(durationSec * 4.6);

    const fallbackZh = [name.slice(0, 20), "家居好物", "厨房神器"];
    const fallbackScript = `Ai đang tìm ${name} dùng tiện hằng ngày trong nhà thì xem hết clip này nha. Thiết kế gọn đẹp, dùng thực tế siêu tiện lợi mà lại bền bỉ. ${product?.usp?.[0] || "Chất liệu xịn, dùng cực kỳ an tâm"}. Giá hiện ${priceText}, ai cần cứ bấm vào giỏ hàng góc trái màn hình để chốt ngay nhé!`;

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      return NextResponse.json({
        zhKeywords: fallbackZh,
        voiceScript: fallbackScript,
        hookTitle: `Review nhanh ${name}`,
        provider: "default",
      });
    }

    const prompt = `Bạn là chuyên gia làm video Affiliate TikTok Shop & Facebook Reels tại Việt Nam.
Cho sản phẩm sau:
- Tên: ${name}
- Giá: ${priceText}
- Mô tả: ${desc}
- Ưu điểm: ${usp}

Hãy trả về JSON hợp lệ gồm 3 trường:
1) "zhKeywords": Mảng đúng 3 từ khóa tìm kiếm bằng tiếng Trung giản thể (ngắn gọn, chuẩn từ khóa bán hàng trên Douyin / 1688 / Xiaohongshu để tìm video quay thật sản phẩm này).
2) "voiceScript": Kịch bản thuyết minh tiếng Việt tự nhiên như KOC thật review (${minWords}–${maxWords} từ để đọc vừa khít ${durationSec} giây), mở đầu bắt trend đánh trúng nỗi đau, giữa nêu công dụng thật, kết thúc có câu chốt hoàn chỉnh kêu gọi bấm giỏ hàng / nhắn tin.
3) "hookTitle": 1 tiêu đề ngắn (<= 70 ký tự) hấp dẫn để đăng TikTok / Facebook Reels.

Chỉ trả về JSON: { "zhKeywords": ["...", "...", "..."], "voiceScript": "...", "hookTitle": "..." }`;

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
              contents: [{ role: "user", parts: [{ text: prompt }] }],
              generationConfig: {
                responseMimeType: "application/json",
                temperature: 0.65,
              },
            }),
            signal: AbortSignal.timeout(15_000),
          }
        );
        if (!res.ok) continue;
        const data = await res.json();
        const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
        if (text) {
          const parsed = JSON.parse(text);
          if (parsed.voiceScript) {
            return NextResponse.json({
              zhKeywords: Array.isArray(parsed.zhKeywords)
                ? parsed.zhKeywords.map(String).slice(0, 3)
                : fallbackZh,
              voiceScript: String(parsed.voiceScript).trim(),
              hookTitle: String(parsed.hookTitle || `Review ${name}`).trim(),
              provider: `gemini (${model})`,
            });
          }
        }
      } catch {
        continue;
      }
    }

    return NextResponse.json({
      zhKeywords: fallbackZh,
      voiceScript: fallbackScript,
      hookTitle: `Review nhanh ${name}`,
      provider: "default",
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi tạo kịch bản Remix" },
      { status: 500 }
    );
  }
}

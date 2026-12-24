import { NextRequest, NextResponse } from "next/server";

const FALLBACK_OPENERS = [
  "Góc chia sẻ thật cho mấy bác trong group đang tìm món này 👇",
  "Có bác nào trong group dùng thử em này chưa, mình mới test thấy quá ổn luôn:",
  "Thấy nhiều anh chị em hay hỏi nên mình lên nhanh bài review chân thật nhé:",
  "Chia sẻ nhẹ 1 món cực đáng tiền mình mới săn được gần đây, ai cần lưu lại nha:",
];

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const title = String(body.title || "");
    const textBody = String(body.body || "");
    const cta = String(body.cta || "");
    const hashtags: string[] = Array.isArray(body.hashtags) ? body.hashtags : [];
    const groupName = String(body.groupName || "Facebook Group");

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      const opener =
        FALLBACK_OPENERS[Math.floor(Math.random() * FALLBACK_OPENERS.length)];
      return NextResponse.json({
        variedText: [
          `${opener}\n${title}`,
          "",
          textBody,
          cta ? `\n👉 ${cta}` : "",
          hashtags.length ? `\n${hashtags.join(" ")}` : "",
        ]
          .join("\n")
          .trim(),
        provider: "fallback",
      });
    }

    const candidates = [
      "gemini-flash-lite-latest",
      "gemini-3.5-flash-lite",
      "gemini-flash-latest",
    ];

    const prompt = `Viết lại bài đăng seeding sau để đăng vào Facebook Group "${groupName}" sao cho tự nhiên như thành viên thật chia sẻ, tránh bị Facebook đánh spam trùng lặp nội dung.
Quy tắc bắt buộc:
- GIỮ NGUYÊN chính xác tên sản phẩm, giá tiền và thông số thật có trong bài gốc (KHÔNG bịa thêm).
- Đổi mới hoàn toàn câu mở đầu (hook), diễn đạt lại các câu giữa cho mới mẻ, tự nhiên, gần gũi.
- Giữ gọn gàng dễ đọc, không dùng markdown đậm/nghiêng (**).
- Trả về JSON hợp lệ: { "variedText": "Toàn bộ nội dung bài đăng hoàn chỉnh kèm hashtag cuối bài" }

Bài gốc:
Tiêu đề: ${title}
Nội dung: ${textBody}
CTA: ${cta}
Hashtags: ${hashtags.join(" ")}`;

    for (const model of candidates) {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ role: "user", parts: [{ text: prompt }] }],
            generationConfig: {
              responseMimeType: "application/json",
              temperature: 0.85,
            },
          }),
          signal: AbortSignal.timeout(18_000),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        if (res.status === 404 || /no longer available|not found/i.test(data.error?.message || "")) {
          continue;
        }
        break;
      }
      const raw = data.candidates?.[0]?.content?.parts?.[0]?.text;
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed.variedText) {
          return NextResponse.json({
            variedText: String(parsed.variedText).trim(),
            provider: `gemini (${model})`,
          });
        }
      }
    }

    const opener =
      FALLBACK_OPENERS[Math.floor(Math.random() * FALLBACK_OPENERS.length)];
    return NextResponse.json({
      variedText: [
        `${opener}\n${title}`,
        "",
        textBody,
        cta ? `\n👉 ${cta}` : "",
        hashtags.length ? `\n${hashtags.join(" ")}` : "",
      ]
        .join("\n")
        .trim(),
      provider: "fallback",
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi tạo biến thể bài viết" },
      { status: 500 }
    );
  }
}

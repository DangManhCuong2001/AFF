import { NextRequest, NextResponse } from "next/server";
import { store } from "@/lib/db/store";
import type { VideoPlan, VideoScene } from "@/types/video";

function buildGroundedFallbackPlan(product: {
  id: string;
  name: string;
  price: number;
  compareAtPrice?: number | null;
  description: string;
  usp: string[];
  shippingPolicy: string;
  images?: string[];
}): VideoPlan {
  const imgs = product.images || [];
  const priceText =
    product.price > 0
      ? `${product.price.toLocaleString("vi-VN")}đ`
      : "giá cực tốt";

  const usp1 =
    product.usp[0] ||
    product.description.slice(0, 70) ||
    "Thiết kế tối ưu, dùng cực kỳ tiện lợi mỗi ngày";
  const usp2 =
    product.usp[1] ||
    product.shippingPolicy ||
    "Giao hàng nhanh toàn quốc, kiểm hàng thoải mái";

  const scenes: VideoScene[] = [
    {
      id: "scene-1",
      label: "Cảnh 1 · Hook (0-3s)",
      durationSec: 3.5,
      headline: `Đừng bỏ qua ${product.name}!`,
      subheadline: `Chỉ ${priceText}`,
      voiceText: `Nếu bạn đang tìm ${product.name} dùng bền mà giá hợp lý thì xem ngay video này nhé!`,
      imageUrl: imgs[0] || null,
    },
    {
      id: "scene-2",
      label: "Cảnh 2 · Điểm ăn tiền 1",
      durationSec: 4,
      headline: "Điểm nổi bật nhất",
      subheadline: usp1,
      voiceText: `Điểm làm mình ưng nhất ở sản phẩm này là: ${usp1}.`,
      imageUrl: imgs[1] || imgs[0] || null,
    },
    {
      id: "scene-3",
      label: "Cảnh 3 · Điểm ăn tiền 2",
      durationSec: 4,
      headline: "Trải nghiệm thực tế",
      subheadline: usp2,
      voiceText: `Không chỉ vậy, ${usp2}. Dùng hằng ngày cực kỳ đáng tiền luôn.`,
      imageUrl: imgs[2] || imgs[0] || null,
    },
    {
      id: "scene-4",
      label: "Cảnh 4 · Chốt đơn (CTA)",
      durationSec: 3.5,
      headline: `Ưu đãi chỉ ${priceText}`,
      subheadline: "Bấm giỏ hàng hoặc inbox ngay!",
      voiceText: `Hiện giá chỉ còn ${priceText}. Nhanh tay bấm đặt ngay kẻo hết ưu đãi hôm nay nhé!`,
      imageUrl: imgs[0] || null,
    },
  ];

  return {
    productId: product.id,
    title: `[Video 9:16] ${product.name}`,
    caption: `Review nhanh ${product.name} — chỉ ${priceText}! ${usp1}`,
    hashtags: ["#Marketall", "#ReviewThat", "#DealHot", "#BanHangDaKenh"],
    scenes,
    totalDurationSec: scenes.reduce((acc, s) => acc + s.durationSec, 0),
    providerUsed: "mock (Grounded Vietnamese)",
  };
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const productId = String(body.productId || "");
    const products = await store.listProducts();
    const product = products.find((p) => p.id === productId);
    if (!product) {
      return NextResponse.json(
        { error: "Không tìm thấy sản phẩm" },
        { status: 404 }
      );
    }

    const fallback = buildGroundedFallbackPlan(product);
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      return NextResponse.json({ plan: fallback });
    }

    const configuredModel = process.env.GEMINI_MODEL?.trim();
    const model =
      configuredModel && configuredModel !== "gemini-2.5-flash"
        ? configuredModel
        : "gemini-flash-lite-latest";
    const prompt = `Tạo kế hoạch video dọc 9:16 (15 giây, 4 cảnh) bán hàng tự nhiên tiếng Việt cho sản phẩm sau (KHÔNG bịa thông số ngoài dữ liệu được cung cấp):
- Tên: ${product.name}
- Giá: ${product.price > 0 ? `${product.price.toLocaleString("vi-VN")}đ` : "chưa công bố"}
- Mô tả: ${product.description || "không có"}
- USP: ${product.usp.join("; ") || "không có"}
- Chính sách ship: ${product.shippingPolicy || "không có"}

Trả về JSON hợp lệ:
{
  "title": "Tiêu đề ngắn gọn",
  "caption": "Caption đăng đa kênh",
  "hashtags": ["#tag1", "#tag2", "#tag3"],
  "scenes": [
    { "label": "Cảnh 1 · Hook", "durationSec": 3.5, "headline": "Chữ lớn trên video (<= 8 từ)", "subheadline": "Phụ đề ngắn (<= 12 từ)", "voiceText": "Lời đọc tự nhiên 1 câu" }
  ]
}`;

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
          signal: AbortSignal.timeout(20_000),
        }
      );

      const data = await res.json();
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
      if (res.ok && text) {
        const parsed = JSON.parse(text);
        const imgs = product.images || [];
        const scenes: VideoScene[] = (parsed.scenes || [])
          .slice(0, 5)
          .map((s: Partial<VideoScene>, idx: number) => ({
            id: `scene-${idx + 1}`,
            label: s.label || `Cảnh ${idx + 1}`,
            durationSec: Number(s.durationSec) || 3.8,
            headline: s.headline || product.name,
            subheadline: s.subheadline || "",
            voiceText: s.voiceText || "",
            imageUrl: imgs[idx % Math.max(imgs.length, 1)] || null,
          }));

        if (scenes.length > 0) {
          const plan: VideoPlan = {
            productId: product.id,
            title: parsed.title || fallback.title,
            caption: parsed.caption || fallback.caption,
            hashtags: Array.isArray(parsed.hashtags)
              ? parsed.hashtags
              : fallback.hashtags,
            scenes,
            totalDurationSec: scenes.reduce((acc, s) => acc + s.durationSec, 0),
            providerUsed: `gemini (${model})`,
          };
          return NextResponse.json({ plan });
        }
      }
    } catch {
      // Fallback cleanly to grounded Vietnamese plan
    }

    return NextResponse.json({ plan: fallback });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi lập kế hoạch video" },
      { status: 500 }
    );
  }
}

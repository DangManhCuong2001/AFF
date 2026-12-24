import type {
  AIProviderType,
  ChatMessage,
  ContentFormat,
  PlatformId,
  Product,
} from "@/types/domain";

export interface GeneratedContentOutput {
  title: string;
  body: string;
  hashtags: string[];
  cta: string;
  providerUsed: string;
}

export interface SalesReplyOutput {
  reply: string;
  intent: "greeting" | "price_inquiry" | "faq" | "order_intent" | "other";
  providerUsed: string;
  extractedOrder?: {
    customerName?: string;
    phone?: string;
    address?: string;
    productId?: string;
    productName?: string;
    qty: number;
    unitPrice?: number;
  };
}

function resolveProvider(preferred: AIProviderType): "gemini" | "openai" | "mock" {
  if (preferred === "mock") return "mock";
  if (preferred === "gemini" && process.env.GEMINI_API_KEY) return "gemini";
  if (preferred === "openai" && process.env.OPENAI_API_KEY) return "openai";
  if (preferred === "auto") {
    if (process.env.GEMINI_API_KEY) return "gemini";
    if (process.env.OPENAI_API_KEY) return "openai";
  }
  return "mock";
}

async function callGeminiJSON<T>(systemPrompt: string, userPrompt: string): Promise<T> {
  const apiKey = process.env.GEMINI_API_KEY!;
  const configured = process.env.GEMINI_MODEL?.trim();
  const candidates = Array.from(
    new Set(
      [
        configured && configured !== "gemini-2.5-flash" ? configured : null,
        "gemini-flash-lite-latest",
        "gemini-3.5-flash-lite",
        "gemini-flash-latest",
      ].filter(Boolean) as string[]
    )
  );

  let lastError = "Gemini API error";

  for (const model of candidates) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: "user", parts: [{ text: userPrompt }] }],
        generationConfig: {
          responseMimeType: "application/json",
          temperature: 0.7,
        },
      }),
    });

    const data = await res.json();
    if (!res.ok) {
      lastError = data.error?.message || `Gemini HTTP ${res.status}`;
      // Try next model candidate if this model is unavailable/deprecated/404
      if (res.status === 404 || /no longer available|not found/i.test(lastError)) {
        continue;
      }
      throw new Error(lastError);
    }

    const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) throw new Error("Gemini không trả về nội dung.");
    return JSON.parse(text) as T;
  }

  throw new Error(lastError);
}

async function callOpenAIJSON<T>(systemPrompt: string, userPrompt: string): Promise<T> {
  const apiKey = process.env.OPENAI_API_KEY!;
  const model = process.env.OPENAI_MODEL || "gpt-4o-mini";

  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
      temperature: 0.7,
    }),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error?.message || `OpenAI HTTP ${res.status}`);
  }
  const text = data.choices?.[0]?.message?.content;
  if (!text) throw new Error("OpenAI không trả về nội dung.");
  return JSON.parse(text) as T;
}

function formatVND(amount: number): string {
  return `${amount.toLocaleString("vi-VN")}đ`;
}

function generateMockPlatformContent(
  product: Product,
  platform: PlatformId,
  format: ContentFormat
): GeneratedContentOutput {
  const uspBullets = product.usp.map((u) => `✅ ${u}`).join("\n");
  const discountNote =
    product.compareAtPrice && product.compareAtPrice > product.price
      ? `Ưu đãi hôm nay chỉ còn ${formatVND(product.price)} (giá gốc ${formatVND(product.compareAtPrice)})!`
      : `Giá cực tốt chỉ ${formatVND(product.price)}!`;

  if (platform === "threads") {
    if (format === "threads_story") {
      return {
        title: `Góc review thật sau 2 tuần dùng ${product.name}`,
        body: [
          `Lúc đầu mình cũng phân vân vì sợ mua online không như hình. Nhưng cầm ${product.name} trên tay mới thấy đáng tiền thật sự.`,
          `Điểm cộng lớn nhất: ${product.usp[0] || product.description}.`,
          `Giá hiện tại chỉ ${formatVND(product.price)} thôi, ai hay cần dùng hằng ngày thì nên thử nhé.`,
        ].join("\n\n"),
        hashtags: ["#threadsreview", "#dealhoi", "#xuhuong"],
        cta: "Ai cần link chính hãng hoặc hỏi thêm chi tiết cứ reply bên dưới mình gửi nha 👇",
        providerUsed: "mock (Smart Vietnamese)",
      };
    }
    return {
      title: `Có ai mê mấy món tiện ích dưới 300k như ${product.name} không? 👀`,
      body: [
        `Mới săn được em ${product.name} giá chỉ ${formatVND(product.price)} mà chất lượng bất ngờ luôn.`,
        `${product.usp.slice(0, 2).map((u) => `• ${u}`).join("\n")}`,
        `Thấy shop đang có ưu đãi freeship nữa nên lên đây rủ mọi người săn chung!`,
      ].join("\n\n"),
      hashtags: ["#threadsvietnam", "#reviewthat"],
      cta: "Reply chấm (.) mình gửi thông tin chi tiết nhé!",
      providerUsed: "mock (Smart Vietnamese)",
    };
  }

  if (platform === "tiktok") {
    if (format === "tiktok_caption") {
      return {
        title: `🔥 ${product.name} chỉ ${formatVND(product.price)} — Chốt nhanh kẻo hết deal!`,
        body: [
          `${product.usp[0] || product.description}`,
          `📦 ${product.shippingPolicy}`,
          `Bấm ngay giỏ hàng góc trái màn hình để áp mã freeship hôm nay nhé!`,
        ].join("\n"),
        hashtags: [
          "#TikTokShop",
          "#ReviewSanPham",
          "#DealHotHomNay",
          "#LearnOnTikTok",
        ],
        cta: "Nhấn giỏ hàng màu vàng góc trái để săn giá ưu đãi!",
        providerUsed: "mock (Smart Vietnamese)",
      };
    }
    return {
      title: `[Kịch bản TikTok 35s] ${product.name}`,
      body: [
        `🎬 [0-3s | HOOK]: (Quay cận cảnh sản phẩm) "Đừng mua ${product.name} nếu bạn chưa xem hết 30 giây này!"`,
        "",
        `🎬 [4-15s | NỖI ĐAU & DEMO]: (Test trực tiếp công năng) ${product.description}`,
        "",
        `🎬 [16-28s | 3 ĐIỂM ĂN TIỀN]:`,
        uspBullets,
        "",
        `🎬 [29-35s | CHỐT ĐƠN]: "${discountNote} ${product.shippingPolicy}. Bấm ngay giỏ hàng góc trái để đặt trước khi hết mã nhé!"`,
      ].join("\n"),
      hashtags: ["#TikTokShopVN", "#KichBanBanHang", "#ReviewCongTam"],
      cta: "Gắn giỏ hàng góc trái + ghim comment hướng dẫn chọn phân loại.",
      providerUsed: "mock (Smart Vietnamese)",
    };
  }

  if (platform === "shopee") {
    if (format === "shopee_feed") {
      return {
        title: `⚡ FLASH SALE SHOPEE: ${product.name} chỉ ${formatVND(product.price)}`,
        body: [
          `Săn ngay siêu phẩm ${product.name} tại gian hàng chính hãng!`,
          uspBullets,
          `🚚 ${product.shippingPolicy}`,
          `🎟️ Áp thêm Voucher Shop + Freeship Xtra để nhận giá hời nhất hôm nay.`,
        ].join("\n\n"),
        hashtags: ["#ShopeeVN", "#ShopeeFeed", "#FreeshipXtra"],
        cta: "Bấm THÊM VÀO GIỎ HÀNG hoặc MUA NGAY để giữ mã giảm giá!",
        providerUsed: "mock (Smart Vietnamese)",
      };
    }
    return {
      title: `[Chuẩn SEO Shopee] ${product.name} Chính Hãng - ${product.category}`,
      body: [
        `🌟 THÔNG TIN SẢN PHẨM: ${product.name}`,
        product.description,
        "",
        `🔥 ƯU ĐIỂM NỔI BẬT:`,
        uspBullets,
        "",
        `📦 CHÍNH SÁCH GIAO HÀNG & CAM KẾT SHOP:`,
        `• ${product.shippingPolicy}`,
        `• Hàng có sẵn số lượng lớn (${product.stockQty} sp), đóng gói cẩn thận giao nhanh trong ngày.`,
        `• Hỗ trợ đổi trả miễn phí theo chính sách Shopee nếu có lỗi từ nhà sản xuất.`,
      ].join("\n"),
      hashtags: ["#ShopeeMall", "#ChinhHang", "#GiaTot"],
      cta: "Chat ngay với Shop nếu cần tư vấn chọn màu/size chuẩn nhất ạ!",
      providerUsed: "mock (Smart Vietnamese)",
    };
  }

  if (format === "fb_storytelling") {
    return {
      title: `Mình từng mất tiền oan 3 lần trước khi tìm được ${product.name}`,
      body: [
        `Trước đây mình mua mấy loại rẻ trên mạng, dùng vài hôm là chán hẳn. Đợt này đổi sang ${product.name} mới thấy đúng là "tiền nào của nấy".`,
        "",
        product.description,
        "",
        "Điểm làm mình ưng nhất:",
        uspBullets,
        "",
        `📦 ${product.shippingPolicy}`,
        `🔥 ${discountNote}`,
      ].join("\n"),
      hashtags: [
        "#ReviewThat",
        "#FacebookShopping",
        `#${product.category.replace(/\s+/g, "")}`,
      ],
      cta: 'Comment "TƯ VẤN" hoặc inbox trực tiếp để shop gửi bảng màu & ưu đãi ngay nhé!',
      providerUsed: "mock (Smart Vietnamese)",
    };
  }

  if (format === "fb_seeding") {
    return {
      title: `Có ai đang tìm ${product.name} dùng bền mà giá dưới 300k không?`,
      body: [
        `Thấy nhiều bác hỏi quá nên em lên luôn kèo ${product.name} đang cháy hàng bên em 👇`,
        "",
        uspBullets,
        "",
        `💰 ${discountNote}`,
        `🚚 ${product.shippingPolicy}`,
      ].join("\n"),
      hashtags: ["#DealHoi", "#HangTotGiaMem", "#BanHangTuDong"],
      cta: "Để lại chấm (.) dưới bài viết, trợ lý AI bên em nhắn báo giá & giữ suất ưu đãi liền ạ!",
      providerUsed: "mock (Smart Vietnamese)",
    };
  }

  return {
    title: `🔥 ${product.name.toUpperCase()} — ${discountNote}`,
    body: [
      product.description,
      "",
      "Tại sao hàng nghìn khách đã chọn sản phẩm này?",
      uspBullets,
      "",
      `🚚 Chính sách giao hàng: ${product.shippingPolicy}`,
      `📦 Kho hiện còn: ${product.stockQty} sản phẩm sẵn sàng giao ngay.`,
    ].join("\n"),
    hashtags: [
      "#UuDaiHomNay",
      "#ChotDonNhanh",
      `#${product.category.replace(/\s+/g, "")}`,
    ],
    cta: 'Nhắn tin ngay cho Page hoặc comment "MUA + SĐT" để được lên đơn tự động trong 10 giây!',
    providerUsed: "mock (Smart Vietnamese)",
  };
}

export async function generatePlatformContent(params: {
  product: Product;
  platform: PlatformId;
  format: ContentFormat;
  tone?: string;
  providerPreference: AIProviderType;
}): Promise<GeneratedContentOutput> {
  const provider = resolveProvider(params.providerPreference);
  if (provider === "mock") {
    return generateMockPlatformContent(
      params.product,
      params.platform,
      params.format
    );
  }

  const systemPrompt = `Bạn là chuyên gia Content Marketing thực chiến tại Việt Nam chuyên viết bài bán hàng trên ${params.platform.toUpperCase()}.
Trả về JSON hợp lệ với đúng các trường:
{
  "title": "Tiêu đề/hook thu hút (1 dòng)",
  "body": "Nội dung bài viết tự nhiên, có xuống dòng rõ ràng, không dùng markdown phức tạp",
  "hashtags": ["#tag1", "#tag2", "#tag3"],
  "cta": "Lời kêu gọi hành động ngắn gọn để khách inbox/comment"
}`;

  const userPrompt = `Viết 1 bài đăng cho nền tảng ${params.platform} theo định dạng "${params.format}" (phong cách: ${params.tone || "tự nhiên, gần gũi, chốt đơn khéo"}).
Thông tin sản phẩm:
- Tên: ${params.product.name}
- Ngành: ${params.product.category}
- Giá bán: ${formatVND(params.product.price)}${params.product.compareAtPrice ? ` (Giá gốc: ${formatVND(params.product.compareAtPrice)})` : ""}
- Mô tả: ${params.product.description}
- Điểm nổi bật (USP): ${params.product.usp.join("; ")}
- Chính sách ship: ${params.product.shippingPolicy}`;

  try {
    const result =
      provider === "gemini"
        ? await callGeminiJSON<Omit<GeneratedContentOutput, "providerUsed">>(
            systemPrompt,
            userPrompt
          )
        : await callOpenAIJSON<Omit<GeneratedContentOutput, "providerUsed">>(
            systemPrompt,
            userPrompt
          );
    return {
      title: result.title || params.product.name,
      body: result.body || "",
      hashtags: Array.isArray(result.hashtags) ? result.hashtags : [],
      cta: result.cta || "",
      providerUsed: provider,
    };
  } catch (err) {
    const fallback = generateMockPlatformContent(
      params.product,
      params.platform,
      params.format
    );
    return {
      ...fallback,
      providerUsed: `mock (fallback sau lỗi ${provider}: ${err instanceof Error ? err.message : "unknown"})`,
    };
  }
}

function extractPhoneVN(text: string): string | undefined {
  const match = text.match(/(?:\+?84|0)(?:\d[\s.-]?){8,9}\d/);
  return match ? match[0].replace(/[\s.-]/g, "") : undefined;
}

function extractQuantity(text: string): number {
  const match = text.match(/(\d+)\s*(?:cái|chiếc|bình|áo|bộ|sp|sản phẩm|cặp|combo)/i);
  if (match) {
    const n = Number(match[1]);
    if (n >= 1 && n <= 50) return n;
  }
  return 1;
}

function findMatchingProduct(
  products: Product[],
  text: string
): Product | undefined {
  const lower = text.toLowerCase();
  for (const p of products) {
    const words = p.name
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length >= 3);
    const hits = words.filter((w) => lower.includes(w));
    if (hits.length >= 2) return p;
    if (lower.includes("bình") && p.name.toLowerCase().includes("bình"))
      return p;
    if (lower.includes("áo") && p.name.toLowerCase().includes("áo")) return p;
    if (lower.includes("polo") && p.name.toLowerCase().includes("polo"))
      return p;
  }
  return products[0];
}

function generateMockSalesReply(
  products: Product[],
  history: ChatMessage[],
  userMessage: string
): SalesReplyOutput {
  const fullContext = [...history.map((m) => m.content), userMessage].join(" ");
  const lower = userMessage.toLowerCase();
  const product = findMatchingProduct(products, fullContext);
  const phone = extractPhoneVN(userMessage) || extractPhoneVN(fullContext);
  const qty = extractQuantity(userMessage);

  // Detect address heuristically when user provides phone or shipping words
  const hasAddressHint =
    /(?:địa chỉ|giao về|ship về|về|phường|quận|huyện|tỉnh|tp|hà nội|hcm|sài gòn|đường|số\s+\d)/i.test(
      userMessage
    );

  if (phone && product) {
    const cleanedAddress = userMessage
      .replace(phone, "")
      .replace(/(?:sđt|sdt|điện thoại|zalo|liên hệ)[:\s]*/gi, "")
      .trim();

    const total = product.price * qty;
    return {
      reply: `Dạ em đã tiếp nhận thông tin đặt hàng của anh/chị ạ! 🎉\n• Sản phẩm: ${product.name} (SL: ${qty})\n• Tạm tính: ${formatVND(total)}\n• SĐT: ${phone}\n• Địa chỉ: ${hasAddressHint && cleanedAddress.length > 6 ? cleanedAddress : "Chờ xác nhận chi tiết"}\n\nEm đã tạo **đơn nháp** trên hệ thống, shop sẽ kiểm tra và gửi hàng sớm nhất ạ. Anh/chị cần ghi chú thêm màu/size không ạ?`,
      intent: "order_intent",
      providerUsed: "mock (Smart Vietnamese)",
      extractedOrder: {
        phone,
        address:
          hasAddressHint && cleanedAddress.length > 6
            ? cleanedAddress
            : "Cần xác nhận địa chỉ chi tiết",
        productId: product.id,
        productName: product.name,
        qty,
        unitPrice: product.price,
      },
    };
  }

  if (/(?:giá|bao nhiêu|bn|nhiêu|tiền)/i.test(lower) && product) {
    return {
      reply: `Dạ ${product.name} bên em đang ưu đãi chỉ **${formatVND(product.price)}**${product.compareAtPrice ? ` (giá gốc ${formatVND(product.compareAtPrice)})` : ""} ạ!\n✨ Điểm nổi bật: ${product.usp[0] || product.description}\n🚚 ${product.shippingPolicy}\n\nAnh/chị muốn lấy mấy sản phẩm để em lên đơn giữ ưu đãi luôn ạ? Chỉ cần nhắn em **SĐT + Địa chỉ** nhé!`,
      intent: "price_inquiry",
      providerUsed: "mock (Smart Vietnamese)",
    };
  }

  if (/(?:ship|giao hàng|vận chuyển|bao lâu|freeship)/i.test(lower) && product) {
    return {
      reply: `Dạ về giao hàng: ${product.shippingPolicy}\nAnh/chị để lại **SĐT + Địa chỉ** kèm số lượng để em lên đơn gửi ngay hôm nay nhé!`,
      intent: "faq",
      providerUsed: "mock (Smart Vietnamese)",
    };
  }

  if (/(?:màu|size|cỡ|đổi|bảo hành)/i.test(lower) && product) {
    const matchedFaq = product.faq.find((f) =>
      lower.split(/\s+/).some((w) => w.length >= 3 && f.q.toLowerCase().includes(w))
    );
    if (matchedFaq) {
      return {
        reply: `Dạ ${matchedFaq.a}\nAnh/chị ưng mẫu này cho em xin **SĐT + Địa chỉ** để em tạo đơn nháp giữ hàng nhé!`,
        intent: "faq",
        providerUsed: "mock (Smart Vietnamese)",
      };
    }
  }

  if (/(?:đặt|mua|chốt|lấy|ship cho)/i.test(lower) && product) {
    return {
      reply: `Dạ tuyệt vời ạ! Để em lên đơn **${product.name}** (${formatVND(product.price)}), anh/chị nhắn giúp em:\n1. Số lượng & màu/size\n2. Số điện thoại nhận hàng\n3. Địa chỉ giao hàng\nEm tạo đơn ngay trong 10 giây ạ!`,
      intent: "order_intent",
      providerUsed: "mock (Smart Vietnamese)",
    };
  }

  const productList = products
    .slice(0, 3)
    .map((p) => `• ${p.name}: ${formatVND(p.price)}`)
    .join("\n");

  return {
    reply: `Dạ em chào anh/chị ạ! 👋 Hiện shop đang có sẵn các sản phẩm hot:\n${productList || "• Đang cập nhật kho sản phẩm"}\n\nAnh/chị đang quan tâm sản phẩm nào để em tư vấn chi tiết & báo ưu đãi freeship ạ?`,
    intent: "greeting",
    providerUsed: "mock (Smart Vietnamese)",
  };
}

export async function generateSalesReply(params: {
  products: Product[];
  history: ChatMessage[];
  userMessage: string;
  providerPreference: AIProviderType;
}): Promise<SalesReplyOutput> {
  const provider = resolveProvider(params.providerPreference);
  if (provider === "mock") {
    return generateMockSalesReply(
      params.products,
      params.history,
      params.userMessage
    );
  }

  const catalogText = params.products
    .map(
      (p) =>
        `- ID: ${p.id} | Tên: ${p.name} | Giá: ${p.price}đ | Tồn: ${p.stockQty} | Ship: ${p.shippingPolicy} | USP: ${p.usp.join("; ")} | FAQ: ${p.faq.map((f) => `${f.q} -> ${f.a}`).join(" | ")}`
    )
    .join("\n");

  const historyText = params.history
    .slice(-8)
    .map((m) => `${m.sender === "customer" ? "Khách" : "Shop"}: ${m.content}`)
    .join("\n");

  const systemPrompt = `Bạn là nhân viên tư vấn chốt đơn Facebook Messenger cực kỳ khéo léo, lễ phép và ngắn gọn (tiếng Việt).
Chỉ dùng thông tin trong danh mục sản phẩm được cung cấp, KHÔNG bịa giá hoặc chính sách.
Nếu khách cung cấp SĐT (kể cả kèm địa chỉ), hãy trích xuất vào trường "extractedOrder".
Trả về JSON hợp lệ:
{
  "reply": "Câu trả lời tự nhiên cho khách",
  "intent": "greeting" | "price_inquiry" | "faq" | "order_intent" | "other",
  "extractedOrder": null hoặc {
    "phone": "SĐT khách",
    "address": "Địa chỉ nếu có",
    "productId": "ID sản phẩm khớp nhất",
    "productName": "Tên sản phẩm",
    "qty": 1,
    "unitPrice": 249000
  }
}`;

  const userPrompt = `Danh mục sản phẩm:\n${catalogText}\n\nLịch sử hội thoại:\n${historyText}\n\nTin nhắn mới của khách: "${params.userMessage}"`;

  try {
    const result =
      provider === "gemini"
        ? await callGeminiJSON<Omit<SalesReplyOutput, "providerUsed">>(
            systemPrompt,
            userPrompt
          )
        : await callOpenAIJSON<Omit<SalesReplyOutput, "providerUsed">>(
            systemPrompt,
            userPrompt
          );
    return {
      reply: result.reply || "Dạ anh/chị đợi em kiểm tra thông tin một chút ạ!",
      intent: result.intent || "other",
      extractedOrder: result.extractedOrder || undefined,
      providerUsed: provider,
    };
  } catch {
    return generateMockSalesReply(
      params.products,
      params.history,
      params.userMessage
    );
  }
}

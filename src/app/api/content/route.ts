import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { store } from "@/lib/db/store";
import { generatePlatformContent } from "@/lib/ai/engine";
import type { ContentFormat, ContentItem, PlatformId } from "@/types/domain";

const PlatformEnum = z.enum(["facebook", "threads", "tiktok", "shopee"]);
const FormatEnum = z.enum([
  "fb_sales_post",
  "fb_storytelling",
  "fb_seeding",
  "threads_hook",
  "threads_story",
  "tiktok_script",
  "tiktok_caption",
  "shopee_listing",
  "shopee_feed",
]);

const SingleGenerateSchema = z.object({
  productId: z.string().min(1),
  platform: PlatformEnum.default("facebook"),
  format: FormatEnum.default("fb_sales_post"),
  tone: z.string().optional(),
});

const BatchGenerateSchema = z.object({
  action: z.literal("batch_generate"),
  productId: z.string().min(1),
  targets: z
    .array(
      z.object({
        platform: PlatformEnum,
        format: FormatEnum,
      })
    )
    .min(1),
  tone: z.string().optional(),
});

export async function GET(req: NextRequest) {
  try {
    const productId = req.nextUrl.searchParams.get("productId");
    const [allContents, products, channels] = await Promise.all([
      store.listContents(),
      store.listProducts(),
      store.listChannels(),
    ]);
    const contents = productId
      ? allContents.filter((c) => c.productId === productId)
      : allContents;
    return NextResponse.json({ contents, products, channels });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi tải nội dung" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const [products, workspace] = await Promise.all([
      store.listProducts(),
      store.getWorkspace(),
    ]);

    // Create a multi-platform AI Video item in Content Vault (product is optional)
    if (body?.action === "create_video") {
      const product = body.productId
        ? products.find((p) => p.id === body.productId) || null
        : null;

      let title = typeof body.title === "string" ? body.title.trim() : "";
      let contentBody = typeof body.body === "string" ? body.body.trim() : "";
      let hashtags: string[] = Array.isArray(body.hashtags) ? body.hashtags : [];
      let cta = typeof body.cta === "string" ? body.cta : "";
      let providerUsed = "manual";

      if ((!contentBody || !title) && product) {
        const generated = await generatePlatformContent({
          product,
          platform: "tiktok",
          format: "tiktok_script",
          tone:
            body.tone ||
            "Năng động, thu hút 3 giây đầu, phù hợp đăng đa nền tảng Reels/TikTok/Shopee",
          providerPreference: workspace.aiProvider,
        });
        if (!title) title = generated.title;
        if (!contentBody) contentBody = generated.body;
        if (hashtags.length === 0) hashtags = generated.hashtags;
        if (!cta) cta = generated.cta;
        providerUsed = generated.providerUsed;
      }

      if (!title) {
        title = product ? `[Video] ${product.name}` : "Video Việt hóa / Remix";
      }
      if (!contentBody) {
        contentBody = title;
      }
      if (hashtags.length === 0) {
        hashtags = ["#review", "#xuhuong", "#tiktokshop"];
      }

      const content = await store.createContent({
        productId: product?.id || null,
        platform: "tiktok",
        format: "tiktok_script",
        mediaType: "video",
        videoUrl: body.videoUrl || null,
        thumbnailUrl: product?.images?.[0] || null,
        durationSec: Number(body.durationSec) || 15,
        publishedPlatforms: [],
        title,
        body: contentBody,
        hashtags,
        cta,
        status: "draft",
        publishLog: product
          ? `Video 9:16 gắn sản phẩm (${providerUsed}) — sẵn sàng đăng lên Facebook Reels, TikTok, Threads, Shopee.`
          : `Video 9:16 độc lập (Việt hóa / Remix) — sẵn sàng đăng lên Facebook Reels, TikTok, Threads.`,
      });

      return NextResponse.json({ content }, { status: 201 });
    }

    // Batch generate across multiple platforms in 1 click
    if (body?.action === "batch_generate") {
      const parsed = BatchGenerateSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json(
          { error: "Danh sách nền tảng không hợp lệ", details: parsed.error.issues },
          { status: 400 }
        );
      }

      const product = products.find((p) => p.id === parsed.data.productId);
      if (!product) {
        return NextResponse.json(
          { error: "Không tìm thấy sản phẩm" },
          { status: 404 }
        );
      }

      const created: ContentItem[] = [];
      for (const target of parsed.data.targets) {
        const generated = await generatePlatformContent({
          product,
          platform: target.platform as PlatformId,
          format: target.format as ContentFormat,
          tone: parsed.data.tone,
          providerPreference: workspace.aiProvider,
        });

        const item = await store.createContent({
          productId: product.id,
          platform: target.platform,
          format: target.format,
          thumbnailUrl: product.images?.[0] || null,
          title: generated.title,
          body: generated.body,
          hashtags: generated.hashtags,
          cta: generated.cta,
          status: "draft",
          publishLog: `AI sinh nội dung bằng: ${generated.providerUsed}`,
        });
        created.push(item);
      }

      return NextResponse.json({ contents: created }, { status: 201 });
    }

    // Single platform content generation
    const parsed = SingleGenerateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Thiếu thông tin tạo nội dung", details: parsed.error.issues },
        { status: 400 }
      );
    }

    const product = products.find((p) => p.id === parsed.data.productId);
    if (!product) {
      return NextResponse.json(
        { error: "Không tìm thấy sản phẩm" },
        { status: 404 }
      );
    }

    const generated = await generatePlatformContent({
      product,
      platform: parsed.data.platform,
      format: parsed.data.format,
      tone: parsed.data.tone,
      providerPreference: workspace.aiProvider,
    });

    const content = await store.createContent({
      productId: product.id,
      platform: parsed.data.platform,
      format: parsed.data.format,
      thumbnailUrl: product.images?.[0] || null,
      title: generated.title,
      body: generated.body,
      hashtags: generated.hashtags,
      cta: generated.cta,
      status: "draft",
      publishLog: `AI sinh nội dung bằng: ${generated.providerUsed}`,
    });

    return NextResponse.json(
      { content, providerUsed: generated.providerUsed },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi sinh nội dung AI" },
      { status: 500 }
    );
  }
}

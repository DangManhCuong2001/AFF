import { NextRequest, NextResponse } from "next/server";
import { store } from "@/lib/db/store";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await req.json();

    const patch: Record<string, unknown> = {};
    if (body.productId !== undefined) {
      const nextProductId =
        typeof body.productId === "string" && body.productId.trim()
          ? body.productId.trim()
          : null;
      patch.productId = nextProductId;
      if (nextProductId) {
        const products = await store.listProducts();
        const prod = products.find((p) => p.id === nextProductId);
        if (prod?.images?.[0]) {
          patch.thumbnailUrl = prod.images[0];
        }
      } else {
        patch.thumbnailUrl = null;
      }
    }
    if (typeof body.title === "string") patch.title = body.title;
    if (typeof body.body === "string") patch.body = body.body;
    if (Array.isArray(body.hashtags)) {
      patch.hashtags = body.hashtags
        .map((t: unknown) => String(t || "").trim())
        .filter(Boolean);
    }

    // Update multiple affiliate links (TikTok Shop + Shopee + Other)
    if (Array.isArray(body.affiliateLinks)) {
      patch.affiliateLinks = body.affiliateLinks
        .filter((l: Record<string, unknown>) => l && typeof l.url === "string" && l.url.trim())
        .map((l: Record<string, unknown>, idx: number) => ({
          id: typeof l.id === "string" && l.id ? l.id : `lnk-${Date.now()}-${idx}`,
          platform:
            l.platform === "tiktokshop" || l.platform === "shopee"
              ? l.platform
              : "other",
          label: typeof l.label === "string" ? l.label.trim() : "",
          url: String(l.url).trim(),
        }));
    }

    // 1-click toggle manual published status for a platform (e.g. uploaded manually on TikTok app)
    if (body.togglePublishedPlatform) {
      const targetPlatform = String(body.togglePublishedPlatform);
      const contents = await store.listContents();
      const existing = contents.find((c) => c.id === id);
      if (!existing) {
        return NextResponse.json(
          { error: "Không tìm thấy nội dung" },
          { status: 404 }
        );
      }
      const pubs = existing.publishedPlatforms || [];
      const already = pubs.some(
        (r) => r.platform === targetPlatform && !r.groupId
      );
      const now = new Date().toISOString();
      const nextPubs = already
        ? pubs.filter((r) => !(r.platform === targetPlatform && !r.groupId))
        : [
            ...pubs,
            {
              platform: targetPlatform as "facebook" | "tiktok" | "threads" | "shopee",
              publishedAt: now,
              log: `Đánh dấu đã đăng thủ công lên ${targetPlatform}.`,
            },
          ];
      patch.publishedPlatforms = nextPubs;
      patch.status = nextPubs.length > 0 ? "published" : "draft";
      if (!already) patch.publishedAt = now;
    }

    const updated = await store.updateContent(id, patch);
    if (!updated) {
      return NextResponse.json(
        { error: "Không tìm thấy nội dung" },
        { status: 404 }
      );
    }
    return NextResponse.json({ ok: true, content: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi cập nhật nội dung" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    await store.deleteContent(id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi xóa nội dung" },
      { status: 500 }
    );
  }
}

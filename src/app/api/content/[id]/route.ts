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
    // Check if this item owns any Supabase Storage files in marketall-videos before deleting
    const allContents = await store.listContents();
    const target = allContents.find((c) => c.id === id);
    await store.deleteContent(id);

    if (target) {
      const supaUrl = (
        process.env.NEXT_PUBLIC_SUPABASE_URL ||
        process.env.SUPABASE_URL ||
        ""
      ).trim();
      const supaKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
      if (supaUrl && supaKey) {
        const extractObjPath = (u?: string | null) => {
          const m = String(u || "").match(
            /\/storage\/v1\/object\/public\/marketall-videos\/(.+?)(?:\?|$)/
          );
          return m ? decodeURIComponent(m[1]) : null;
        };
        const otherUsed = new Set<string>();
        for (const c of allContents) {
          if (c.id === id) continue;
          const vp = extractObjPath(c.videoUrl);
          const tp = extractObjPath(c.thumbnailUrl);
          if (vp) otherUsed.add(vp);
          if (tp) otherUsed.add(tp);
        }
        const toDelete = [
          extractObjPath(target.videoUrl),
          extractObjPath(target.thumbnailUrl),
        ].filter((p): p is string => Boolean(p) && !otherUsed.has(p!));
        if (toDelete.length > 0) {
          await fetch(`${supaUrl}/storage/v1/object/marketall-videos`, {
            method: "DELETE",
            headers: {
              Authorization: `Bearer ${supaKey}`,
              apikey: supaKey,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ prefixes: toDelete }),
            signal: AbortSignal.timeout(10_000),
          }).catch(() => {});
        }
      }
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi xóa nội dung" },
      { status: 500 }
    );
  }
}

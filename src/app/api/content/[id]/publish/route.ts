import { NextRequest, NextResponse } from "next/server";
import { store } from "@/lib/db/store";
import { getChannelAdapter } from "@/lib/adapters/registry";
import type { PlatformId } from "@/types/domain";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await req.json().catch(() => ({}));
    const contents = await store.listContents();
    const item = contents.find((c) => c.id === id);
    if (!item) {
      return NextResponse.json(
        { error: "Không tìm thấy bài viết" },
        { status: 404 }
      );
    }

    // Record a semi-auto Facebook Group post in publishedPlatforms history
    if (body.action === "mark_group_posted") {
      const groupId = String(body.groupId || "");
      const groupName = String(body.groupName || "Facebook Group");
      const now = new Date().toISOString();
      const existingRecords = item.publishedPlatforms || [];
      const nextRecords = [
        ...existingRecords.filter((r) => r.groupId !== groupId),
        {
          platform: "facebook" as const,
          groupId,
          groupName,
          publishedAt: now,
          log: `Đã đăng vào Group "${groupName}" lúc ${new Date(now).toLocaleTimeString("vi-VN")}.`,
        },
      ];
      const updated = await store.updateContent(id, {
        status: "published",
        publishedAt: now,
        publishedPlatforms: nextRecords,
        publishLog: `Đã đăng vào Facebook Group "${groupName}".`,
      });
      return NextResponse.json({ content: updated });
    }

    if (body.action === "update") {
      const updated = await store.updateContent(id, {
        title: body.title ?? item.title,
        body: body.body ?? item.body,
        videoUrl: body.videoUrl !== undefined ? body.videoUrl : item.videoUrl,
        status: body.status ?? item.status,
        scheduledAt: body.scheduledAt ?? item.scheduledAt,
      });
      return NextResponse.json({ content: updated });
    }

    // Target platform can be overridden (especially for Video items published to ANY platform!)
    const targetPlatform: PlatformId = body.targetPlatform || item.platform;
    const connection = await store.getChannel(targetPlatform);
    if (!connection) {
      return NextResponse.json(
        { error: `Chưa cấu hình kết nối cho kênh ${targetPlatform}` },
        { status: 400 }
      );
    }

    // Support selecting a specific Facebook Fanpage when multiple pages are connected
    let effectiveConnection = connection;
    let selectedFbPageId: string | undefined;
    let selectedFbPageName: string | undefined;
    if (targetPlatform === "facebook") {
      const requestedPageId =
        typeof body.facebookPageId === "string"
          ? body.facebookPageId.trim()
          : "";
      const savedPages = Array.isArray(connection.credentials?.pages)
        ? connection.credentials.pages
        : [];
      const matchedPage = requestedPageId
        ? savedPages.find((p) => p.pageId === requestedPageId)
        : savedPages.find((p) => p.pageId === connection.credentials?.pageId);

      if (matchedPage) {
        selectedFbPageId = matchedPage.pageId;
        selectedFbPageName = matchedPage.name;
        effectiveConnection = {
          ...connection,
          accountName: matchedPage.name,
          credentials: {
            ...connection.credentials,
            pageId: matchedPage.pageId,
            accessToken: matchedPage.accessToken,
          },
        };
      } else {
        selectedFbPageId = connection.credentials?.pageId || undefined;
        selectedFbPageName = connection.accountName || undefined;
      }
    }

    // Attach up to 4 product images automatically so Fanpage posts always include photos
    let productImages: string[] = [];
    if (item.productId) {
      const products = await store.listProducts();
      const prod = products.find((p) => p.id === item.productId);
      if (prod?.images?.length) {
        productImages = Array.from(new Set(prod.images)).slice(0, 4);
      }
    }

    const enrichedItem = {
      ...item,
      thumbnailUrl: item.thumbnailUrl || productImages[0] || null,
      imageUrls: productImages,
      isAigc: Boolean(body.isAigc),
    };

    const adapter = getChannelAdapter(targetPlatform);
    const result =
      item.mediaType === "video"
        ? await adapter.publishVideo(enrichedItem, effectiveConnection)
        : await adapter.publishContent(enrichedItem, effectiveConnection);

    const now = new Date().toISOString();
    const existingRecords = item.publishedPlatforms || [];
    const nextRecords = result.ok
      ? [
          ...existingRecords.filter((r) => {
            if (r.groupId) return true;
            if (targetPlatform === "facebook" && selectedFbPageId) {
              return !(r.platform === "facebook" && (!r.pageId || r.pageId === selectedFbPageId));
            }
            return r.platform !== targetPlatform;
          }),
          {
            platform: targetPlatform,
            ...(selectedFbPageId ? { pageId: selectedFbPageId } : {}),
            ...(selectedFbPageName ? { pageName: selectedFbPageName } : {}),
            externalPostId: result.externalPostId,
            publishedAt: now,
            log: result.log,
          },
        ]
      : existingRecords;

    const updated = await store.updateContent(id, {
      status: result.ok ? "published" : item.status === "published" ? "published" : "failed",
      publishedAt: result.ok ? now : item.publishedAt,
      externalPostId: result.externalPostId ?? item.externalPostId ?? null,
      publishLog: result.log,
      publishedPlatforms: nextRecords,
    });

    return NextResponse.json({ content: updated, result });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi đăng bài" },
      { status: 500 }
    );
  }
}

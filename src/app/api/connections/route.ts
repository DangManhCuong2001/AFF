import { NextRequest, NextResponse } from "next/server";
import { store } from "@/lib/db/store";
import { tikTokTokenStore } from "@/lib/tiktok/token-store";
import { getTikTokConfig } from "@/lib/tiktok/auth";
import type {
  ChannelConnection,
  FacebookPageAccount,
  PlatformId,
} from "@/types/domain";

const ALL_PLATFORMS: PlatformId[] = ["facebook", "tiktok", "threads", "shopee"];

function getExistingFbPages(
  channel: ChannelConnection | null
): FacebookPageAccount[] {
  const pages = Array.isArray(channel?.credentials?.pages)
    ? channel.credentials.pages.filter((p) => p?.pageId && p?.accessToken)
    : [];
  const legacyId = channel?.credentials?.pageId?.trim();
  const legacyToken = channel?.credentials?.accessToken?.trim();
  if (
    legacyId &&
    legacyToken &&
    !pages.some((p) => p.pageId === legacyId)
  ) {
    return [
      {
        pageId: legacyId,
        name: channel?.accountName || `Page ${legacyId}`,
        accessToken: legacyToken,
        addedAt: channel?.updatedAt || new Date().toISOString(),
      },
      ...pages,
    ];
  }
  return pages;
}

function mergeFbPages(
  existing: FacebookPageAccount[],
  incoming: FacebookPageAccount[]
): FacebookPageAccount[] {
  const map = new Map<string, FacebookPageAccount>();
  for (const p of existing) {
    if (p.pageId && p.accessToken) map.set(p.pageId, p);
  }
  for (const p of incoming) {
    if (p.pageId && p.accessToken) {
      map.set(p.pageId, {
        ...map.get(p.pageId),
        ...p,
        addedAt: p.addedAt || map.get(p.pageId)?.addedAt || new Date().toISOString(),
      });
    }
  }
  return Array.from(map.values());
}

async function resolveFacebookPagesFromToken(
  rawToken: string
): Promise<{ ok: true; pages: FacebookPageAccount[]; isNeverExpiring: boolean; exchangeWarning?: string } | { ok: false; error: string }> {
  let workingToken = rawToken.trim();
  let isNeverExpiring = false;
  let exchangeWarning: string | undefined;
  const appId = process.env.FACEBOOK_APP_ID?.trim();
  const appSecret = process.env.FACEBOOK_APP_SECRET?.trim();
  if (appId && appSecret) {
    try {
      const exRes = await fetch(
        `https://graph.facebook.com/v21.0/oauth/access_token?grant_type=fb_exchange_token&client_id=${encodeURIComponent(appId)}&client_secret=${encodeURIComponent(appSecret)}&fb_exchange_token=${encodeURIComponent(workingToken)}`,
        { signal: AbortSignal.timeout(10_000) }
      );
      const exData = await exRes.json().catch(() => ({}));
      if (exRes.ok && typeof exData.access_token === "string") {
        workingToken = exData.access_token;
        isNeverExpiring = true;
      } else {
        exchangeWarning = `Không đổi được sang token vĩnh viễn (${exData?.error?.message || `HTTP ${exRes.status}`}) — token hiện tại sẽ hết hạn sau ~1-2 giờ. Kiểm tra lại FACEBOOK_APP_ID / FACEBOOK_APP_SECRET.`;
      }
    } catch {
      exchangeWarning = "Không kết nối được Meta để đổi sang token vĩnh viễn — token hiện tại có thể hết hạn sau ~1-2 giờ.";
    }
  } else {
    exchangeWarning = "Thiếu FACEBOOK_APP_ID hoặc FACEBOOK_APP_SECRET nên chưa đổi được sang token vĩnh viễn (token hiện tại sẽ hết hạn sau ~1-2 giờ).";
  }

  // Try /me/accounts first (if User Access Token -> returns ALL Fanpages the user manages!)
  const accountsRes = await fetch(
    `https://graph.facebook.com/v21.0/me/accounts?fields=id,name,access_token&limit=50&access_token=${encodeURIComponent(workingToken)}`,
    { signal: AbortSignal.timeout(10_000) }
  );
  const accountsData = await accountsRes.json().catch(() => ({}));
  if (
    accountsRes.ok &&
    Array.isArray(accountsData.data) &&
    accountsData.data.length > 0
  ) {
    const now = new Date().toISOString();
    const pages: FacebookPageAccount[] = accountsData.data
      .filter((p: { id?: string; name?: string }) => p?.id)
      .map((p: { id: string; name?: string; access_token?: string }) => ({
        pageId: String(p.id),
        name: String(p.name || `Page ${p.id}`),
        accessToken: String(p.access_token || workingToken),
        addedAt: now,
      }));
    if (pages.length > 0) {
      return { ok: true, pages, isNeverExpiring, exchangeWarning };
    }
  }

  // Otherwise treat as a Page Access Token directly via /me
  const meRes = await fetch(
    `https://graph.facebook.com/v21.0/me?fields=id,name&access_token=${encodeURIComponent(rawToken.trim())}`,
    { signal: AbortSignal.timeout(10_000) }
  );
  const meData = await meRes.json().catch(() => ({}));
  if (!meRes.ok || meData.error || !meData.id) {
    return {
      ok: false,
      error: meData.error?.message || `Meta Graph API lỗi (HTTP ${meRes.status}).`,
    };
  }
  return {
    ok: true,
    pages: [
      {
        pageId: String(meData.id),
        name: String(meData.name || `Page ${meData.id}`),
        accessToken: rawToken.trim(),
        addedAt: new Date().toISOString(),
      },
    ],
    isNeverExpiring: false,
  };
}

export async function GET() {
  try {
    const existing = await store.listChannels();
    const byPlatform = new Map(existing.map((c) => [c.platform, c]));

    const channels = ALL_PLATFORMS.map(
      (p) =>
        byPlatform.get(p) || {
          id: `default-${p}`,
          workspaceId: "00000000-0000-0000-0000-000000000001",
          platform: p,
          mode: "live" as const,
          accountName: "",
          credentials: {},
          isActive: true,
          updatedAt: new Date().toISOString(),
        }
    );

    const tiktokToken = await tikTokTokenStore.get();
    const tiktokConfig = getTikTokConfig();

    return NextResponse.json({
      channels,
      envStatus: {
        facebookToken: Boolean(process.env.FACEBOOK_PAGE_ACCESS_TOKEN),
        tiktokClient: Boolean(
          tiktokConfig.clientKey && tiktokConfig.clientSecret
        ),
        tiktokRedirectUri: tiktokConfig.redirectUri,
      },
      tiktokOAuth: {
        connected: Boolean(tiktokToken?.accessToken),
        openId: tiktokToken?.openId || null,
        scope: tiktokToken?.scope || null,
        expiresAt: tiktokToken?.expiresAt || null,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi tải danh sách kết nối" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();

    // Add one or more Facebook Fanpages via Page Token or User Token (keeps existing pages!)
    if (body.action === "add_fb_page") {
      const token = String(body.accessToken || "").trim();
      if (!token) {
        return NextResponse.json(
          { error: "Vui lòng dán Page Access Token hoặc User Access Token." },
          { status: 400 }
        );
      }
      const resolved = await resolveFacebookPagesFromToken(token);
      if (!resolved.ok) {
        return NextResponse.json({ error: resolved.error }, { status: 400 });
      }
      const existing = await store.getChannel("facebook");
      const currentPages = getExistingFbPages(existing);
      const nextPages = mergeFbPages(currentPages, resolved.pages);
      const activePageId =
        existing?.credentials?.pageId || resolved.pages[0].pageId;
      const activePage =
        nextPages.find((p) => p.pageId === activePageId) || nextPages[0];

      const updated = await store.upsertChannel("facebook", {
        mode: "live",
        accountName: activePage.name,
        credentials: {
          ...(existing?.credentials || {}),
          pageId: activePage.pageId,
          accessToken: activePage.accessToken,
          pages: nextPages,
        },
        isActive: true,
      });

      const names = resolved.pages.map((p) => `"${p.name}"`).join(", ");
      const baseMsg =
        resolved.pages.length > 1
          ? `Đã thêm ${resolved.pages.length} Fanpage: ${names}!`
          : `Đã thêm Fanpage ${names} (ID: ${resolved.pages[0].pageId})!`;
      const expiryNote = resolved.isNeverExpiring
        ? " (Token vĩnh viễn — không hết hạn)"
        : resolved.exchangeWarning
          ? ` ⚠️ ${resolved.exchangeWarning}`
          : " ⚠️ Đây là Page Token ngắn hạn (~1-2 giờ), hãy dán User Token để tự đổi sang vĩnh viễn.";
      return NextResponse.json({
        ok: true,
        channel: updated,
        pages: nextPages,
        addedPages: resolved.pages,
        isNeverExpiring: resolved.isNeverExpiring,
        message: `${baseMsg}${expiryNote}`,
      });
    }

    if (body.action === "set_default_fb_page") {
      const targetPageId = String(body.pageId || "").trim();
      const existing = await store.getChannel("facebook");
      const currentPages = getExistingFbPages(existing);
      const target = currentPages.find((p) => p.pageId === targetPageId);
      if (!target) {
        return NextResponse.json(
          { error: "Không tìm thấy Fanpage cần đặt mặc định." },
          { status: 404 }
        );
      }
      const updated = await store.upsertChannel("facebook", {
        mode: "live",
        accountName: target.name,
        credentials: {
          ...(existing?.credentials || {}),
          pageId: target.pageId,
          accessToken: target.accessToken,
          pages: currentPages,
        },
        isActive: true,
      });
      return NextResponse.json({
        ok: true,
        channel: updated,
        pages: currentPages,
        message: `Đã đặt "${target.name}" làm Fanpage mặc định!`,
      });
    }

    if (body.action === "delete_fb_page") {
      const targetPageId = String(body.pageId || "").trim();
      const existing = await store.getChannel("facebook");
      const currentPages = getExistingFbPages(existing);
      const nextPages = currentPages.filter((p) => p.pageId !== targetPageId);
      const nextDefault =
        existing?.credentials?.pageId === targetPageId
          ? nextPages[0] || null
          : nextPages.find((p) => p.pageId === existing?.credentials?.pageId) ||
            nextPages[0] ||
            null;

      const updated = await store.upsertChannel("facebook", {
        mode: nextDefault ? "live" : "sandbox",
        accountName: nextDefault?.name || "",
        credentials: {
          ...(existing?.credentials || {}),
          pageId: nextDefault?.pageId || "",
          accessToken: nextDefault?.accessToken || "",
          pages: nextPages,
        },
        isActive: true,
      });
      return NextResponse.json({
        ok: true,
        channel: updated,
        pages: nextPages,
      });
    }

    // Save Facebook target Groups list without overwriting FB credentials
    if (body.action === "save_fb_groups") {
      const existing = await store.getChannel("facebook");
      const updated = await store.upsertChannel("facebook", {
        mode: existing?.mode || "sandbox",
        accountName: existing?.accountName || "FB Page Test (Sandbox)",
        credentials: {
          ...(existing?.credentials || {}),
          groups: Array.isArray(body.groups) ? body.groups : [],
        },
        isActive: true,
      });
      return NextResponse.json({
        ok: true,
        groups: updated.credentials?.groups || [],
      });
    }

    const platform = body.platform as PlatformId;
    if (!ALL_PLATFORMS.includes(platform)) {
      return NextResponse.json(
        { error: "Nền tảng không hợp lệ" },
        { status: 400 }
      );
    }

    const existing = await store.getChannel(platform);
    const updated = await store.upsertChannel(platform, {
      mode: "live",
      accountName: body.accountName || `${platform} Account`,
      credentials: {
        ...(existing?.credentials || {}),
        pageId: body.pageId ?? "",
        accessToken: body.accessToken ?? "",
        adAccountId: body.adAccountId ?? "",
        verifyToken: body.verifyToken ?? "",
      },
      isActive: true,
    });

    return NextResponse.json({ ok: true, channel: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi lưu kết nối" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const platform = body.platform as PlatformId;
    const channel = await store.getChannel(platform);

    // 1. Facebook Graph API Live Check
    if (platform === "facebook") {
      const accessToken = (
        body.accessToken ||
        channel?.credentials?.accessToken ||
        process.env.FACEBOOK_PAGE_ACCESS_TOKEN ||
        ""
      ).trim();
      const pageId = (
        body.pageId ||
        channel?.credentials?.pageId ||
        process.env.FACEBOOK_PAGE_ID ||
        ""
      ).trim();

      if (!accessToken) {
        return NextResponse.json({
          ok: false,
          platform,
          message:
            "Chưa có Facebook Page Access Token. Dán Token rồi bấm Kiểm tra lại.",
        });
      }

      const resolved = await resolveFacebookPagesFromToken(accessToken);
      if (!resolved.ok) {
        return NextResponse.json({
          ok: false,
          platform,
          message: resolved.error,
        });
      }

      const currentPages = getExistingFbPages(channel);
      const nextPages = mergeFbPages(currentPages, resolved.pages);
      const picked =
        (pageId
          ? resolved.pages.find((p) => p.pageId === pageId)
          : null) || resolved.pages[0];

      await store.upsertChannel("facebook", {
        mode: "live",
        accountName: picked.name,
        credentials: {
          ...(channel?.credentials || {}),
          pageId: picked.pageId,
          accessToken: picked.accessToken,
          pages: nextPages,
          adAccountId: body.adAccountId ?? channel?.credentials?.adAccountId ?? "",
          verifyToken:
            body.verifyToken ||
            channel?.credentials?.verifyToken ||
            "automkt_verify_token",
        },
        isActive: true,
      });

      return NextResponse.json({
        ok: true,
        platform,
        accountId: picked.pageId,
        accountName: picked.name,
        resolvedPageToken: picked.accessToken,
        pages: nextPages,
        message:
          resolved.pages.length > 1
            ? `Kết nối & đã tự động lưu ${resolved.pages.length} Fanpage (mặc định: "${picked.name}")${resolved.isNeverExpiring ? " với Page Token VĨNH VIỄN" : ""}!`
            : `Kết nối & đã tự động lưu Facebook Page "${picked.name}" (ID: ${picked.pageId})${resolved.isNeverExpiring ? " với Page Token VĨNH VIỄN" : ""}!`,
      });
    }

    // 2. Threads Graph API Live Check
    if (platform === "threads") {
      const accessToken = (
        body.accessToken ||
        channel?.credentials?.accessToken ||
        ""
      ).trim();
      if (!accessToken) {
        return NextResponse.json({
          ok: false,
          platform,
          message:
            "Chưa có Threads Access Token. Hiện kênh đang sẵn sàng ở chế độ Sandbox.",
        });
      }
      const res = await fetch(
        `https://graph.threads.net/v1.0/me?fields=id,username,name&access_token=${encodeURIComponent(accessToken)}`,
        { signal: AbortSignal.timeout(10_000) }
      );
      const data = await res.json();
      if (!res.ok || data.error) {
        return NextResponse.json({
          ok: false,
          platform,
          message:
            data.error?.message || `Threads API lỗi (HTTP ${res.status}).`,
        });
      }
      return NextResponse.json({
        ok: true,
        platform,
        accountId: data.id,
        accountName: data.username ? `@${data.username}` : data.name || data.id,
        message: `Kết nối Threads thành công: @${data.username || data.id}.`,
      });
    }

    // 3. TikTok OAuth & Token Check
    if (platform === "tiktok") {
      const token = await tikTokTokenStore.get();
      const manualRefresh = (
        body.accessToken ||
        channel?.credentials?.accessToken ||
        ""
      ).trim();

      if (token?.accessToken) {
        const expired = token.expiresAt < Date.now();
        return NextResponse.json({
          ok: !expired,
          platform,
          accountId: token.openId,
          message: expired
            ? "Phiên TikTok OAuth đã hết hạn — hãy bấm Kết nối lại TikTok OAuth."
            : `Đã kết nối TikTok OAuth (OpenID: ${token.openId}, Scope: ${token.scope || "default"}).`,
        });
      }
      if (manualRefresh) {
        return NextResponse.json({
          ok: true,
          platform,
          message:
            "Đã lưu TikTok Refresh Token (sẵn sàng tự động làm mới token khi đăng video Live).",
        });
      }
      return NextResponse.json({
        ok: false,
        platform,
        message:
          "Chưa kết nối TikTok OAuth và chưa nhập Refresh Token. Hiện đang chạy Sandbox.",
      });
    }

    // 4. Shopee Open Platform Check
    if (platform === "shopee") {
      const shopId = (body.pageId || channel?.credentials?.pageId || "").trim();
      const partnerId = (
        body.adAccountId ||
        channel?.credentials?.adAccountId ||
        ""
      ).trim();
      const accessToken = (
        body.accessToken ||
        channel?.credentials?.accessToken ||
        ""
      ).trim();

      if (!shopId || !partnerId || !accessToken) {
        return NextResponse.json({
          ok: false,
          platform,
          message:
            "Thiếu Shop ID, Partner ID hoặc Access Token của Shopee Open Platform. Hiện kênh đang chạy Sandbox.",
        });
      }

      return NextResponse.json({
        ok: true,
        platform,
        accountId: shopId,
        message: `Đã cấu hình đủ thông tin Shopee Shop ID: ${shopId} (Partner: ${partnerId}).`,
      });
    }

    return NextResponse.json({ ok: false, message: "Nền tảng không hỗ trợ" });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        message: err instanceof Error ? err.message : "Lỗi kiểm tra kết nối",
      },
      { status: 500 }
    );
  }
}

import { NextRequest, NextResponse } from "next/server";
import { store } from "@/lib/db/store";
import { tikTokTokenStore } from "@/lib/tiktok/token-store";
import { getTikTokConfig } from "@/lib/tiktok/auth";
import type { PlatformId } from "@/types/domain";

const ALL_PLATFORMS: PlatformId[] = ["facebook", "tiktok", "threads", "shopee"];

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

      // If FACEBOOK_APP_ID & FACEBOOK_APP_SECRET are set in .env, automatically exchange
      // short-lived User Token -> Long-Lived User Token -> Never-Expiring Page Access Token!
      let workingToken = accessToken;
      let isNeverExpiring = false;
      const appId = process.env.FACEBOOK_APP_ID?.trim();
      const appSecret = process.env.FACEBOOK_APP_SECRET?.trim();
      if (appId && appSecret) {
        try {
          const exRes = await fetch(
            `https://graph.facebook.com/v21.0/oauth/access_token?grant_type=fb_exchange_token&client_id=${encodeURIComponent(appId)}&client_secret=${encodeURIComponent(appSecret)}&fb_exchange_token=${encodeURIComponent(accessToken)}`,
            { signal: AbortSignal.timeout(10_000) }
          );
          const exData = await exRes.json().catch(() => ({}));
          if (exRes.ok && typeof exData.access_token === "string") {
            workingToken = exData.access_token;
            isNeverExpiring = true;
          }
        } catch {
          // fall back to original token
        }
      }

      // Check /me/accounts first: if user pasted a User Access Token, auto-extract their Fanpage & real Page Access Token!
      const accountsRes = await fetch(
        `https://graph.facebook.com/v21.0/me/accounts?fields=id,name,access_token,fan_count&access_token=${encodeURIComponent(workingToken)}`,
        { signal: AbortSignal.timeout(10_000) }
      );
      const accountsData = await accountsRes.json().catch(() => ({}));

      if (
        accountsRes.ok &&
        Array.isArray(accountsData.data) &&
        accountsData.data.length > 0
      ) {
        const picked =
          (pageId
            ? accountsData.data.find(
                (p: { id: string }) => p.id === pageId
              )
            : null) || accountsData.data[0];

        const resolvedToken = picked.access_token || workingToken;
        await store.upsertChannel("facebook", {
          mode: "live",
          accountName: picked.name,
          credentials: {
            ...(channel?.credentials || {}),
            pageId: picked.id,
            accessToken: resolvedToken,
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
          accountId: picked.id,
          accountName: picked.name,
          resolvedPageToken: resolvedToken,
          message: `Kết nối & đã tự động lưu Fanpage "${picked.name}" (ID: ${picked.id})${isNeverExpiring ? " với Page Token VĨNH VIỄN (không hết hạn)" : ""}! Bạn có thể qua Kho nội dung đăng bài thật ngay.`,
        });
      }

      // Otherwise treat as a Page Access Token directly — ALWAYS query "me" first so pasting a new Page Token
      // never gets stuck showing the old Page ID that was still sitting in the form input!
      const target = "me";
      const res = await fetch(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(target)}?fields=id,name&access_token=${encodeURIComponent(accessToken)}`,
        { signal: AbortSignal.timeout(10_000) }
      );
      const data = await res.json();
      if (!res.ok || data.error) {
        return NextResponse.json({
          ok: false,
          platform,
          message:
            data.error?.message || `Meta Graph API lỗi (HTTP ${res.status}).`,
        });
      }

      await store.upsertChannel("facebook", {
        mode: "live",
        accountName: data.name,
        credentials: {
          ...(channel?.credentials || {}),
          pageId: data.id,
          accessToken,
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
        accountId: data.id,
        accountName: data.name,
        message: `Kết nối & đã tự động lưu Facebook Page "${data.name}" (ID: ${data.id}) ở chế độ LIVE!`,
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

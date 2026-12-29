import { NextRequest, NextResponse } from "next/server";
import { fetchTikTokUserProfile, getValidAccessToken } from "@/lib/tiktok/auth";
import {
  getTikTokAccount,
  listTikTokAccounts,
  removeTikTokAccount,
  upsertTikTokAccount,
} from "@/lib/tiktok/token-store";

export async function GET() {
  try {
    let accounts = await listTikTokAccounts();
    const now = Date.now();

    // Auto-backfill real TikTok nickname/username/avatar for any account still using placeholder "TikTok (...)"
    let backfilled = false;
    for (const acc of accounts) {
      if (/^TikTok \([^)]+\)$/.test(acc.displayName) || !acc.avatarUrl) {
        try {
          const token = await getValidAccessToken(acc.openId);
          const profile = await fetchTikTokUserProfile(token);
          if (profile.displayName || profile.username || profile.avatarUrl) {
            await upsertTikTokAccount({ ...acc, ...profile });
            backfilled = true;
          }
        } catch {
          // ignore transient profile fetch error
        }
      }
    }
    if (backfilled) {
      accounts = await listTikTokAccounts();
    }

    return NextResponse.json({
      accounts: accounts.map((a) => ({
        openId: a.openId,
        displayName: a.displayName,
        username: a.username || null,
        avatarUrl: a.avatarUrl || null,
        scope: a.scope,
        expired: now >= a.expiresAt && !a.refreshToken,
        updatedAt: a.updatedAt,
      })),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi tải danh sách kênh TikTok" },
      { status: 500 },
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      openId?: string;
      displayName?: string;
    };
    const openId = String(body.openId || "").trim();
    const displayName = String(body.displayName || "").trim();
    if (!openId || !displayName) {
      return NextResponse.json(
        { error: "Thiếu openId hoặc tên kênh mới." },
        { status: 400 },
      );
    }
    const existing = await getTikTokAccount(openId);
    if (!existing) {
      return NextResponse.json(
        { error: "Không tìm thấy kênh TikTok." },
        { status: 404 },
      );
    }
    const updated = await upsertTikTokAccount({ ...existing, displayName });
    return NextResponse.json({
      ok: true,
      account: {
        openId: updated.openId,
        displayName: updated.displayName,
        username: updated.username || null,
        avatarUrl: updated.avatarUrl || null,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi đổi tên kênh TikTok" },
      { status: 500 },
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const openId = req.nextUrl.searchParams.get("openId")?.trim() || "";
    if (!openId) {
      return NextResponse.json({ error: "Thiếu openId" }, { status: 400 });
    }
    const remaining = await removeTikTokAccount(openId);
    return NextResponse.json({
      ok: true,
      count: remaining.length,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi xóa kênh TikTok" },
      { status: 500 },
    );
  }
}

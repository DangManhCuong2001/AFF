import { NextRequest, NextResponse } from "next/server";
import {
  listTikTokAccounts,
  removeTikTokAccount,
} from "@/lib/tiktok/token-store";

export async function GET() {
  try {
    const accounts = await listTikTokAccounts();
    const now = Date.now();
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

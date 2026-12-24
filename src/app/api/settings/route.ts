import { NextRequest, NextResponse } from "next/server";
import { store } from "@/lib/db/store";
import { PLANNED_PLATFORMS } from "@/lib/adapters/registry";

export async function GET() {
  try {
    const [workspace, channels] = await Promise.all([
      store.getWorkspace(),
      store.listChannels(),
    ]);
    return NextResponse.json({
      storageMode: store.getStorageMode(),
      aiKeysConfigured: {
        gemini: Boolean(process.env.GEMINI_API_KEY),
        openai: Boolean(process.env.OPENAI_API_KEY),
      },
      workspace,
      channels,
      plannedPlatforms: PLANNED_PLATFORMS,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi tải cài đặt" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();

    if (body.workspace) {
      await store.updateWorkspace({
        name: body.workspace.name,
        aiProvider: body.workspace.aiProvider,
        telegramChatId: body.workspace.telegramChatId,
      });
    }

    if (body.facebookChannel) {
      await store.upsertChannel("facebook", {
        mode: body.facebookChannel.mode === "live" ? "live" : "sandbox",
        accountName:
          body.facebookChannel.accountName || "FB Page Test (Sandbox)",
        credentials: {
          pageId: body.facebookChannel.pageId ?? "",
          accessToken: body.facebookChannel.accessToken ?? "",
          adAccountId: body.facebookChannel.adAccountId ?? "",
          verifyToken:
            body.facebookChannel.verifyToken || "automkt_verify_token",
        },
        isActive: true,
      });
    }

    if (body.tiktokChannel) {
      await store.upsertChannel("tiktok", {
        mode: body.tiktokChannel.mode === "live" ? "live" : "sandbox",
        accountName:
          body.tiktokChannel.accountName || "TikTok Account (Sandbox)",
        credentials: {
          accessToken: body.tiktokChannel.refreshToken ?? "",
        },
        isActive: true,
      });
    }

    const [workspace, channels] = await Promise.all([
      store.getWorkspace(),
      store.listChannels(),
    ]);

    return NextResponse.json({ ok: true, workspace, channels });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi lưu cài đặt" },
      { status: 500 }
    );
  }
}

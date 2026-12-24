import { NextRequest, NextResponse } from "next/server";
import { store } from "@/lib/db/store";

const GRAPH_VERSION = "v21.0";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const fbChannel = await store.getChannel("facebook");

    const accessToken = (
      body.accessToken ||
      fbChannel?.credentials?.accessToken ||
      process.env.FACEBOOK_PAGE_ACCESS_TOKEN ||
      ""
    ).trim();

    const pageId = (
      body.pageId ||
      fbChannel?.credentials?.pageId ||
      process.env.FACEBOOK_PAGE_ID ||
      ""
    ).trim();

    if (!accessToken) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Chưa có Facebook Page Access Token. Hãy dán Token vào ô trên hoặc thêm FACEBOOK_PAGE_ACCESS_TOKEN vào .env.",
        },
        { status: 400 }
      );
    }

    const target = pageId || "me";
    const url = `https://graph.facebook.com/${GRAPH_VERSION}/${encodeURIComponent(target)}?fields=id,name,fan_count&access_token=${encodeURIComponent(accessToken)}`;

    const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
    const data = await res.json();

    if (!res.ok || data.error) {
      return NextResponse.json(
        {
          ok: false,
          error:
            data.error?.message ||
            `Meta Graph API lỗi (HTTP ${res.status}). Kiểm tra lại Page Access Token.`,
          code: data.error?.code,
        },
        { status: 400 }
      );
    }

    return NextResponse.json({
      ok: true,
      page: {
        id: data.id,
        name: data.name,
        fanCount: data.fan_count ?? null,
      },
      message: `Kết nối thành công tới Facebook Page "${data.name}" (ID: ${data.id})!`,
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : "Lỗi kiểm tra kết nối Facebook",
      },
      { status: 500 }
    );
  }
}

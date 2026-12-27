import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const maxDuration = 60;

const ALLOWED_HOST_PATTERN =
  /(?:^|\.)(?:douyinvod\.com|iesdouyin\.com|douyin\.com|douyinpic\.com|snssdk\.com|bytedance\.com|byteimg\.com|zjcdn\.com|amemv\.com|tiktokcdn\.com)$/i;

export async function GET(req: NextRequest) {
  const rawUrl = req.nextUrl.searchParams.get("url")?.trim() || "";
  const filename =
    req.nextUrl.searchParams.get("name")?.replace(/[^a-zA-Z0-9._-]/g, "") ||
    "douyin-video.mp4";
  const download = req.nextUrl.searchParams.get("download") === "1";

  if (!rawUrl) {
    return NextResponse.json({ error: "Thiếu tham số url." }, { status: 400 });
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return NextResponse.json({ error: "URL không hợp lệ." }, { status: 400 });
  }

  if (
    (parsed.protocol !== "https:" && parsed.protocol !== "http:") ||
    !ALLOWED_HOST_PATTERN.test(parsed.hostname)
  ) {
    return NextResponse.json(
      { error: `Domain không được phép: ${parsed.hostname}` },
      { status: 403 },
    );
  }

  try {
    const upstream = await fetch(parsed.toString(), {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148",
        Referer: "https://www.douyin.com/",
      },
      redirect: "follow",
      signal: AbortSignal.timeout(45_000),
    });

    if (!upstream.ok || !upstream.body) {
      return NextResponse.json(
        { error: `Không tải được video từ CDN Douyin (HTTP ${upstream.status}).` },
        { status: 502 },
      );
    }

    const contentType =
      upstream.headers.get("content-type") || "video/mp4";
    const headers = new Headers({
      "Content-Type": contentType,
      "Cache-Control": "private, max-age=3600",
    });
    if (download) {
      headers.set("Content-Disposition", `attachment; filename="${filename}"`);
    }
    const len = upstream.headers.get("content-length");
    if (len) headers.set("Content-Length", len);

    return new NextResponse(upstream.body, { status: 200, headers });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Lỗi kết nối khi tải video Douyin.",
      },
      { status: 502 },
    );
  }
}

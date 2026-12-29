import { NextRequest, NextResponse } from "next/server";

export const maxDuration = 60;

const ALLOWED_HOST_PATTERN =
  /(?:^|\.)(?:douyinvod\.com|iesdouyin\.com|douyin\.com|douyinpic\.com|snssdk\.com|bytedance\.com|byteimg\.com|zjcdn\.com|amemv\.com|tiktokcdn\.com)$/i;

async function fetchFreshDouyinPlayUrls(awemeId: string): Promise<string[]> {
  const apiKey = process.env.TIKHUB_API_KEY?.trim();
  if (!apiKey || !/^\d{10,25}$/.test(awemeId)) return [];
  const endpoints = [
    `https://api.tikhub.io/api/v1/douyin/web/fetch_one_video?aweme_id=${encodeURIComponent(awemeId)}`,
    `https://api.tikhub.io/api/v1/douyin/app/v3/fetch_one_video?aweme_id=${encodeURIComponent(awemeId)}`,
  ];
  for (const ep of endpoints) {
    try {
      const r = await fetch(ep, {
        headers: {
          Authorization: `Bearer ${apiKey}`,
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(20_000),
      });
      if (!r.ok) continue;
      const json = (await r.json()) as Record<string, unknown>;
      const data = (json.data ?? {}) as Record<string, unknown>;
      const detail = (data.aweme_detail ?? data) as Record<string, unknown>;
      const video = (detail.video ?? {}) as Record<string, unknown>;
      const urls: string[] = [];
      const addList = (arr: unknown) => {
        if (!Array.isArray(arr)) return;
        for (const u of arr) {
          if (typeof u === "string" && /^https?:\/\//.test(u)) {
            const clean = u.replace("/playwm/", "/play/");
            if (!urls.includes(clean)) urls.push(clean);
            if (!urls.includes(u)) urls.push(u);
          }
        }
      };
      const bitRates = Array.isArray(video.bit_rate) ? video.bit_rate : [];
      for (const br of bitRates) {
        addList(((br as Record<string, unknown>)?.play_addr as Record<string, unknown>)?.url_list);
      }
      addList((video.play_addr as Record<string, unknown>)?.url_list);
      addList((video.download_addr as Record<string, unknown>)?.url_list);
      if (urls.length > 0) return urls;
    } catch {
      continue;
    }
  }
  return [];
}

async function fetchDouyinCdn(targetUrl: string): Promise<Response> {
  return fetch(targetUrl, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148",
      Referer: "https://www.douyin.com/",
    },
    redirect: "follow",
    signal: AbortSignal.timeout(45_000),
  });
}

export async function GET(req: NextRequest) {
  const rawUrl = req.nextUrl.searchParams.get("url")?.trim() || "";
  const awemeId = req.nextUrl.searchParams.get("awemeId")?.trim() || "";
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
    let upstream = await fetchDouyinCdn(parsed.toString());

    // Douyin CDN signed MP4 URLs expire after ~2-6 hours (HTTP 403/404/410).
    // Automatically refresh this single video's fresh MP4 URL via TikHub when awemeId is provided!
    if (
      (!upstream.ok || !upstream.body) &&
      [403, 404, 410].includes(upstream.status) &&
      awemeId
    ) {
      const freshUrls = await fetchFreshDouyinPlayUrls(awemeId);
      for (const candidate of freshUrls) {
        try {
          const u = new URL(candidate);
          if (!ALLOWED_HOST_PATTERN.test(u.hostname)) continue;
          const retryRes = await fetchDouyinCdn(u.toString());
          if (retryRes.ok && retryRes.body) {
            upstream = retryRes;
            break;
          }
        } catch {
          continue;
        }
      }
    }

    if (!upstream.ok || !upstream.body) {
      return NextResponse.json(
        {
          error: `Không tải được video từ CDN Douyin (HTTP ${upstream.status}).${
            upstream.status === 403
              ? " Link video Douyin đã hết hạn — hãy bấm Quét lại kênh hoặc thử lại."
              : ""
          }`,
        },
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

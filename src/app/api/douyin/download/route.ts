import { NextRequest, NextResponse } from "next/server";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  listDouyinChannels,
  upsertDouyinChannel,
  type StoredDouyinVideo,
} from "@/lib/douyin-store";

const VIDEO_CACHE_DIR = path.join(process.cwd(), ".data", "douyin-videos");

export const maxDuration = 60;

const ALLOWED_HOST_PATTERN =
  /(?:^|\.)(?:douyinvod\.com|iesdouyin\.com|douyin\.com|douyinpic\.com|snssdk\.com|bytedance\.com|byteimg\.com|zjcdn\.com|amemv\.com|tiktokcdn\.com)$/i;

function extractPlayUrlsFromVideoObj(video: Record<string, unknown>): string[] {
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
    addList(
      ((br as Record<string, unknown>)?.play_addr as Record<string, unknown>)
        ?.url_list,
    );
  }
  addList((video.play_addr as Record<string, unknown>)?.url_list);
  addList((video.download_addr as Record<string, unknown>)?.url_list);
  return urls;
}

/**
 * Refresh the ENTIRE channel (~20 videos) in 1 single TikHub request and save fresh URLs
 * back to .data/douyin-channels.json so subsequent clicks in the same channel cost 0 requests!
 */
async function refreshWholeChannelVideos(
  secUserId: string,
  targetAwemeId: string,
): Promise<{ refreshed: boolean; targetUrls: string[] }> {
  const apiKey = process.env.TIKHUB_API_KEY?.trim();
  if (!apiKey || !secUserId) return { refreshed: false, targetUrls: [] };
  try {
    // Skip re-fetching the whole channel if we ALREADY refreshed it within the last 90 minutes
    const existingChannels = await listDouyinChannels();
    const existingCh = existingChannels.find((c) => c.secUserId === secUserId);
    if (
      existingCh?.updatedAt &&
      Date.now() - Date.parse(existingCh.updatedAt) < 90 * 60 * 1000
    ) {
      return { refreshed: false, targetUrls: [] };
    }

    const ep = `https://api.tikhub.io/api/v1/douyin/web/fetch_user_post_videos?sec_user_id=${encodeURIComponent(secUserId)}&max_cursor=0&count=35`;
    const r = await fetch(ep, {
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(25_000),
    });
    if (!r.ok) return { refreshed: false, targetUrls: [] };
    const json = (await r.json()) as Record<string, unknown>;
    const data = (json.data ?? {}) as Record<string, unknown>;
    const list = Array.isArray(data.aweme_list) ? data.aweme_list : [];
    if (list.length === 0) return { refreshed: false, targetUrls: [] };

    const parsedVideos: StoredDouyinVideo[] = [];
    let targetUrls: string[] = [];

    for (const raw of list) {
      const item = raw as Record<string, unknown>;
      const id = String(item.aweme_id || "").trim();
      if (!id) continue;
      const video = (item.video ?? {}) as Record<string, unknown>;
      const urls = extractPlayUrlsFromVideoObj(video);
      if (urls.length === 0) continue;
      if (id === targetAwemeId) targetUrls = urls;

      const coverList =
        ((video.origin_cover as Record<string, unknown>)?.url_list as string[]) ||
        ((video.cover as Record<string, unknown>)?.url_list as string[]) ||
        [];
      const author = (item.author ?? {}) as Record<string, unknown>;
      const stats = (item.statistics ?? {}) as Record<string, unknown>;
      const durMs = Number(video.duration || item.duration || 0);
      parsedVideos.push({
        awemeId: id,
        desc: String(item.desc || "").trim(),
        createTime: Number(item.create_time || 0),
        durationSec: durMs > 1000 ? Math.round(durMs / 1000) : Math.round(durMs),
        coverUrl: coverList[0] || "",
        playUrl: urls[0],
        shareUrl: `https://www.douyin.com/video/${id}`,
        diggCount: Number(stats.digg_count || 0),
        authorName: String(author.nickname || "").trim(),
      });
    }

    if (parsedVideos.length > 0) {
      await upsertDouyinChannel({
        secUserId,
        videos: parsedVideos,
        hasMore: Boolean(data.has_more),
        nextCursor: String(data.max_cursor || "0"),
        append: false,
      });
      return { refreshed: true, targetUrls };
    }
  } catch {
    // fall through
  }
  return { refreshed: false, targetUrls: [] };
}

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
      const urls = extractPlayUrlsFromVideoObj(video);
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
  const secUserId = req.nextUrl.searchParams.get("secUserId")?.trim() || "";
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

  // 0. Check local MP4 cache first (0 TikHub requests & instant re-remix!)
  const safeAwemeId = /^\d{10,25}$/.test(awemeId) ? awemeId : "";
  const cachedMp4Path = safeAwemeId
    ? path.join(VIDEO_CACHE_DIR, `${safeAwemeId}.mp4`)
    : "";
  if (cachedMp4Path) {
    try {
      const cachedBuf = await readFile(cachedMp4Path);
      if (cachedBuf.length > 50_000) {
        const headers = new Headers({
          "Content-Type": "video/mp4",
          "Content-Length": String(cachedBuf.length),
          "Cache-Control": "private, max-age=3600",
          "X-Douyin-Cache": "local-disk",
        });
        if (download) {
          headers.set("Content-Disposition", `attachment; filename="${filename}"`);
        }
        return new NextResponse(cachedBuf, { status: 200, headers });
      }
    } catch {
      // cache miss
    }
  }

  try {
    let upstream = await fetchDouyinCdn(parsed.toString());
    let channelRefreshed = false;

    // 1. Before spending ANY TikHub credit on 403, check if .data/douyin-channels.json
    //    already has a newer playUrl for this awemeId (from an earlier channel refresh)!
    if (
      (!upstream.ok || !upstream.body) &&
      [403, 404, 410].includes(upstream.status) &&
      safeAwemeId
    ) {
      try {
        const saved = await listDouyinChannels();
        for (const ch of saved) {
          const hit = ch.videos.find((v) => v.awemeId === safeAwemeId);
          if (hit?.playUrl && hit.playUrl !== parsed.toString()) {
            const retrySaved = await fetchDouyinCdn(hit.playUrl);
            if (retrySaved.ok && retrySaved.body) {
              upstream = retrySaved;
              break;
            }
          }
        }
      } catch {
        // ignore store read error
      }
    }

    // 2. Douyin CDN signed MP4 URLs expire after ~2-6 hours (HTTP 403/404/410).
    //    Refresh the ENTIRE channel (~20 videos) in 1 single TikHub request when secUserId is provided,
    //    so subsequent clicks in the same channel cost 0 extra requests!
    if (
      (!upstream.ok || !upstream.body) &&
      [403, 404, 410].includes(upstream.status) &&
      safeAwemeId
    ) {
      let freshUrls: string[] = [];
      if (secUserId) {
        const batch = await refreshWholeChannelVideos(secUserId, safeAwemeId);
        channelRefreshed = batch.refreshed;
        freshUrls = batch.targetUrls;
      }
      if (freshUrls.length === 0) {
        freshUrls = await fetchFreshDouyinPlayUrls(safeAwemeId);
      }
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
    if (channelRefreshed) {
      headers.set("X-Douyin-Channel-Refreshed", "1");
    }
    if (download) {
      headers.set("Content-Disposition", `attachment; filename="${filename}"`);
    }

    // Cache MP4 to local disk when awemeId is present so re-remixing costs 0 TikHub requests forever!
    if (cachedMp4Path && /video|octet-stream/i.test(contentType)) {
      const buf = Buffer.from(await upstream.arrayBuffer());
      if (buf.length > 50_000) {
        void mkdir(VIDEO_CACHE_DIR, { recursive: true })
          .then(() => writeFile(cachedMp4Path, buf))
          .catch(() => {});
      }
      headers.set("Content-Length", String(buf.length));
      return new NextResponse(buf, { status: 200, headers });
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

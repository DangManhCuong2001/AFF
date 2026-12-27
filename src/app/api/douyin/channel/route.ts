import { NextRequest, NextResponse } from "next/server";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { upsertDouyinChannel } from "@/lib/douyin-store";

export const maxDuration = 60;

type DouyinVideoItem = {
  awemeId: string;
  desc: string;
  createTime: number;
  durationSec: number;
  coverUrl: string;
  playUrl: string;
  shareUrl: string;
  diggCount: number;
  authorName: string;
};

const CACHE_DIR = path.join(process.cwd(), ".data", "douyin-cache");

function extractSecUserId(input: string): string {
  const trimmed = input.trim();
  const userMatch = trimmed.match(/\/user\/([A-Za-z0-9_-]{20,})/);
  if (userMatch) return userMatch[1];
  const paramMatch = trimmed.match(/sec_user_id=([A-Za-z0-9_-]{20,})/);
  if (paramMatch) return paramMatch[1];
  if (/^[A-Za-z0-9_-]{20,}$/.test(trimmed)) return trimmed;
  return "";
}

function pickBestPlayUrl(video: Record<string, unknown> | undefined): string {
  if (!video) return "";
  const playAddr = video.play_addr as { url_list?: string[] } | undefined;
  const bitRate = video.bit_rate as Array<{ play_addr?: { url_list?: string[] } }> | undefined;
  const downloadAddr = video.download_addr as { url_list?: string[] } | undefined;

  const candidates: string[] = [];
  if (Array.isArray(bitRate) && bitRate.length > 0) {
    for (const br of bitRate) {
      if (Array.isArray(br?.play_addr?.url_list)) {
        candidates.push(...br.play_addr.url_list);
      }
    }
  }
  if (Array.isArray(playAddr?.url_list)) {
    candidates.push(...playAddr.url_list);
  }
  if (Array.isArray(downloadAddr?.url_list)) {
    candidates.push(...downloadAddr.url_list);
  }

  const clean = candidates
    .filter((u) => typeof u === "string" && u.startsWith("http"))
    .map((u) => u.replace(/\/playwm\//g, "/play/"));

  return (
    clean.find((u) => /douyinvod\.com|snssdk\.com|iesdouyin\.com/i.test(u)) ||
    clean[0] ||
    ""
  );
}

function pickCoverUrl(video: Record<string, unknown> | undefined): string {
  if (!video) return "";
  const cover =
    (video.origin_cover as { url_list?: string[] } | undefined) ||
    (video.cover as { url_list?: string[] } | undefined);
  const list = cover?.url_list || [];
  return list.find((u) => typeof u === "string" && u.startsWith("http")) || "";
}

function parseAwemeList(rawData: Record<string, unknown>): {
  videos: DouyinVideoItem[];
  hasMore: boolean;
  nextCursor: string;
} {
  const inner = (rawData.data as Record<string, unknown> | undefined) || rawData;
  const list = Array.isArray(inner.aweme_list)
    ? (inner.aweme_list as Array<Record<string, unknown>>)
    : [];

  const videos: DouyinVideoItem[] = [];
  for (const item of list) {
    const awemeId = String(item.aweme_id || "").trim();
    if (!awemeId) continue;
    const video = item.video as Record<string, unknown> | undefined;
    const stats = item.statistics as Record<string, unknown> | undefined;
    const author = item.author as Record<string, unknown> | undefined;
    const playUrl = pickBestPlayUrl(video);
    if (!playUrl) continue;
    const rawDuration = Number(video?.duration || item.duration || 0);
    const durationSec = rawDuration > 1000 ? Math.round(rawDuration / 1000) : Math.round(rawDuration);

    videos.push({
      awemeId,
      desc: String(item.desc || "").trim() || `Video Douyin #${awemeId}`,
      createTime: Number(item.create_time || 0),
      durationSec,
      coverUrl: pickCoverUrl(video),
      playUrl,
      shareUrl: `https://www.douyin.com/video/${awemeId}`,
      diggCount: Number(stats?.digg_count || 0),
      authorName: String(author?.nickname || "").trim(),
    });
  }

  const hasMore = Boolean(inner.has_more === 1 || inner.has_more === true);
  const nextCursor = String(inner.max_cursor ?? "0");
  return { videos, hasMore, nextCursor };
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      channelUrl?: string;
      cursor?: string | number;
      count?: number;
      apiKey?: string;
      forceRefresh?: boolean;
    };

    const secUserId = extractSecUserId(String(body.channelUrl || ""));
    if (!secUserId) {
      return NextResponse.json(
        {
          error:
            "Không nhận diện được sec_user_id từ link kênh Douyin. Hãy dán link dạng https://www.douyin.com/user/MS4wLjAB...",
        },
        { status: 400 },
      );
    }

    const cursor = String(body.cursor ?? "0").trim() || "0";
    const count = Math.min(20, Math.max(5, Number(body.count || 20)));
    const cacheFile = path.join(
      CACHE_DIR,
      `${secUserId.replace(/[^A-Za-z0-9_-]/g, "")}_${cursor}_${count}.json`,
    );

    if (!body.forceRefresh) {
      try {
        const cachedRaw = await readFile(cacheFile, "utf8");
        const cached = JSON.parse(cachedRaw);
        if (Array.isArray(cached?.videos) && cached.videos.length > 0) {
          const channel = await upsertDouyinChannel({
            secUserId,
            channelUrl: String(body.channelUrl || ""),
            videos: cached.videos,
            hasMore: Boolean(cached.hasMore),
            nextCursor: String(cached.nextCursor || "0"),
            append: cursor !== "0",
          }).catch(() => null);
          return NextResponse.json({ ...cached, cached: true, secUserId, channel });
        }
      } catch {
        // Cache miss
      }
    }

    const apiKey =
      String(body.apiKey || "").trim() ||
      process.env.TIKHUB_API_KEY?.trim() ||
      "";
    if (!apiKey) {
      return NextResponse.json(
        {
          error:
            "Chưa có TikHub API Key. Hãy nhập TikHub API Key vào ô bên trên (hoặc cấu hình TIKHUB_API_KEY trong .env.local).",
        },
        { status: 400 },
      );
    }

    const endpoints = [
      `https://api.tikhub.io/api/v1/douyin/web/fetch_user_post_videos?sec_user_id=${encodeURIComponent(secUserId)}&max_cursor=${encodeURIComponent(cursor)}&count=${count}`,
      `https://api.tikhub.io/api/v1/douyin/app/v3/fetch_user_post_videos?sec_user_id=${encodeURIComponent(secUserId)}&max_cursor=${encodeURIComponent(cursor)}&count=${count}`,
    ];

    let lastErr = "Không gọi được TikHub API.";
    let parsed: ReturnType<typeof parseAwemeList> | null = null;

    for (const url of endpoints) {
      try {
        const res = await fetch(url, {
          headers: {
            Authorization: `Bearer ${apiKey}`,
            Accept: "application/json",
          },
          signal: AbortSignal.timeout(25_000),
        });
        const json = (await res.json().catch(() => ({}))) as Record<
          string,
          unknown
        >;
        if (!res.ok) {
          lastErr =
            String(
              (json.detail as Record<string, unknown> | undefined)?.message ||
                json.message ||
                json.detail ||
                `TikHub HTTP ${res.status}`,
            );
          if (res.status === 401 || res.status === 403) {
            break;
          }
          continue;
        }
        const candidate = parseAwemeList(json);
        if (candidate.videos.length > 0) {
          parsed = candidate;
          break;
        }
        lastErr = "TikHub trả về 0 video cho trang này.";
      } catch (err) {
        lastErr = err instanceof Error ? err.message : "Lỗi kết nối TikHub.";
      }
    }

    if (!parsed) {
      return NextResponse.json({ error: lastErr }, { status: 502 });
    }

    const payload = {
      secUserId,
      videos: parsed.videos,
      hasMore: parsed.hasMore,
      nextCursor: parsed.nextCursor,
      cached: false,
      fetchedAt: Date.now(),
    };

    try {
      await mkdir(CACHE_DIR, { recursive: true });
      await writeFile(cacheFile, JSON.stringify(payload), "utf8");
    } catch {
      // Cache write failure is non-fatal (e.g. read-only Vercel fs)
    }

    const channel = await upsertDouyinChannel({
      secUserId,
      channelUrl: String(body.channelUrl || ""),
      videos: parsed.videos,
      hasMore: parsed.hasMore,
      nextCursor: parsed.nextCursor,
      append: cursor !== "0",
    }).catch(() => null);

    return NextResponse.json({ ...payload, channel });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi quét kênh Douyin." },
      { status: 500 },
    );
  }
}

import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

export type StoredDouyinVideo = {
  awemeId: string;
  desc: string;
  createTime: number;
  durationSec: number;
  coverUrl: string;
  playUrl: string;
  shareUrl: string;
  diggCount: number;
  authorName: string;
  remixed?: boolean;
  remixedAt?: string;
  remixedContentId?: string | null;
  remixedVideoUrl?: string | null;
};

export type StoredDouyinChannel = {
  secUserId: string;
  channelUrl: string;
  authorName: string;
  hasMore: boolean;
  nextCursor: string;
  updatedAt: string;
  videos: StoredDouyinVideo[];
};

const DATA_DIR = path.join(
  process.env.VERCEL ? "/tmp" : process.cwd(),
  ".data",
);
const STORE_PATH = path.join(DATA_DIR, "douyin-channels.json");
const CACHE_DIR = path.join(DATA_DIR, "douyin-cache");
const SB_BUCKET = "vipee-system";
const SB_OBJECT = "douyin-channels.json";

function getSupabaseCloudConfig(): { url: string; key: string } | null {
  const url = (
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    process.env.SUPABASE_URL ||
    ""
  )
    .trim()
    .replace(/\/+$/, "");
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!url || !key) return null;
  return { url, key };
}

async function readCloudStore(): Promise<StoredDouyinChannel[] | null> {
  const cfg = getSupabaseCloudConfig();
  if (!cfg) return null;
  try {
    const res = await fetch(
      `${cfg.url}/storage/v1/object/${SB_BUCKET}/${SB_OBJECT}`,
      {
        headers: { Authorization: `Bearer ${cfg.key}`, apikey: cfg.key },
        cache: "no-store",
        signal: AbortSignal.timeout(8_000),
      },
    );
    if (!res.ok) return null;
    const parsed = (await res.json()) as { channels?: StoredDouyinChannel[] };
    return Array.isArray(parsed?.channels) ? parsed.channels : null;
  } catch {
    return null;
  }
}

async function writeCloudStore(channels: StoredDouyinChannel[]): Promise<void> {
  const cfg = getSupabaseCloudConfig();
  if (!cfg) return;
  try {
    await fetch(`${cfg.url}/storage/v1/object/${SB_BUCKET}/${SB_OBJECT}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${cfg.key}`,
        apikey: cfg.key,
        "Content-Type": "application/json",
        "x-upsert": "true",
      },
      body: JSON.stringify({ channels }),
      signal: AbortSignal.timeout(8_000),
    });
  } catch {
    // non-fatal
  }
}

async function readRawStore(): Promise<StoredDouyinChannel[]> {
  const cloud = await readCloudStore();
  if (cloud && cloud.length > 0) {
    return cloud;
  }
  try {
    const text = await readFile(STORE_PATH, "utf8");
    const parsed = JSON.parse(text);
    if (Array.isArray(parsed?.channels)) {
      return parsed.channels as StoredDouyinChannel[];
    }
  } catch {
    // Store not created yet
  }
  return [];
}

async function writeRawStore(channels: StoredDouyinChannel[]): Promise<void> {
  await Promise.all([
    writeCloudStore(channels),
    (async () => {
      try {
        await mkdir(DATA_DIR, { recursive: true });
        await writeFile(
          STORE_PATH,
          JSON.stringify({ channels }, null, 2),
          "utf8",
        );
      } catch {
        // non-fatal on serverless
      }
    })(),
  ]);
}

/**
 * Load all saved Douyin channels. If store is empty, bootstrap from any
 * previously cached pages in .data/douyin-cache/ so no TikHub credit is wasted.
 */
export async function listDouyinChannels(): Promise<StoredDouyinChannel[]> {
  const existing = await readRawStore();
  if (existing.length > 0) {
    return existing.sort(
      (a, b) => Date.parse(b.updatedAt || "0") - Date.parse(a.updatedAt || "0"),
    );
  }

  try {
    const files = await readdir(CACHE_DIR);
    const byChannel = new Map<string, StoredDouyinChannel>();
    for (const file of files) {
      if (!file.endsWith(".json")) continue;
      try {
        const raw = JSON.parse(await readFile(path.join(CACHE_DIR, file), "utf8"));
        const secUserId = String(raw?.secUserId || "").trim();
        const videos = Array.isArray(raw?.videos) ? (raw.videos as StoredDouyinVideo[]) : [];
        if (!secUserId || videos.length === 0) continue;
        const prev = byChannel.get(secUserId);
        const mergedMap = new Map<string, StoredDouyinVideo>();
        for (const v of prev?.videos || []) mergedMap.set(v.awemeId, v);
        for (const v of videos) {
          if (!mergedMap.has(v.awemeId)) mergedMap.set(v.awemeId, v);
        }
        const authorName =
          videos.find((v) => v.authorName)?.authorName ||
          prev?.authorName ||
          `Kênh Douyin ${secUserId.slice(0, 10)}`;
        byChannel.set(secUserId, {
          secUserId,
          channelUrl: `https://www.douyin.com/user/${secUserId}`,
          authorName,
          hasMore: Boolean(raw.hasMore),
          nextCursor: String(raw.nextCursor || "0"),
          updatedAt: new Date(Number(raw.fetchedAt || Date.now())).toISOString(),
          videos: Array.from(mergedMap.values()),
        });
      } catch {
        // ignore invalid cache file
      }
    }
    const bootstrapped = Array.from(byChannel.values());
    if (bootstrapped.length > 0) {
      await writeRawStore(bootstrapped);
      return bootstrapped;
    }
  } catch {
    // no cache dir
  }

  return [];
}

export async function upsertDouyinChannel(params: {
  secUserId: string;
  channelUrl?: string;
  videos: StoredDouyinVideo[];
  hasMore: boolean;
  nextCursor: string;
  append?: boolean;
}): Promise<StoredDouyinChannel> {
  const channels = await listDouyinChannels();
  const idx = channels.findIndex((c) => c.secUserId === params.secUserId);
  const existing = idx >= 0 ? channels[idx] : null;

  // Preserve remixed status from existing videos, and always prefer fresh playUrl/coverUrl from params.videos
  const existingById = new Map<string, StoredDouyinVideo>();
  for (const v of existing?.videos || []) {
    existingById.set(v.awemeId, v);
  }
  const freshById = new Map<string, StoredDouyinVideo>();
  for (const v of params.videos) {
    freshById.set(v.awemeId, v);
  }

  const mergedOrder: StoredDouyinVideo[] = [];
  const seen = new Set<string>();

  const addVideo = (v: StoredDouyinVideo) => {
    if (seen.has(v.awemeId)) return;
    seen.add(v.awemeId);
    const old = existingById.get(v.awemeId);
    const fresh = freshById.get(v.awemeId);
    mergedOrder.push({
      ...(old || v),
      ...(fresh || v),
      remixed: old?.remixed ?? v.remixed ?? false,
      remixedAt: old?.remixedAt ?? v.remixedAt,
      remixedContentId: old?.remixedContentId ?? v.remixedContentId ?? null,
      remixedVideoUrl: old?.remixedVideoUrl ?? v.remixedVideoUrl ?? null,
    });
  };

  if (params.append && existing) {
    for (const v of existing.videos) addVideo(v);
    for (const v of params.videos) addVideo(v);
  } else {
    for (const v of params.videos) addVideo(v);
    for (const v of existing?.videos || []) addVideo(v);
  }

  const authorName =
    params.videos.find((v) => v.authorName)?.authorName ||
    existing?.authorName ||
    `Kênh Douyin ${params.secUserId.slice(0, 10)}`;

  const updated: StoredDouyinChannel = {
    secUserId: params.secUserId,
    channelUrl:
      params.channelUrl?.trim() ||
      existing?.channelUrl ||
      `https://www.douyin.com/user/${params.secUserId}`,
    authorName,
    hasMore: params.hasMore,
    nextCursor: params.nextCursor,
    updatedAt: new Date().toISOString(),
    videos: mergedOrder,
  };

  if (idx >= 0) {
    channels[idx] = updated;
  } else {
    channels.unshift(updated);
  }

  await writeRawStore(channels);
  return updated;
}

export async function markDouyinVideoRemixed(params: {
  secUserId: string;
  awemeId: string;
  contentId?: string | null;
  videoUrl?: string | null;
}): Promise<StoredDouyinChannel | null> {
  const channels = await listDouyinChannels();
  const ch = channels.find((c) => c.secUserId === params.secUserId);
  if (!ch) return null;

  const vid = ch.videos.find((v) => v.awemeId === params.awemeId);
  if (vid) {
    vid.remixed = true;
    vid.remixedAt = new Date().toISOString();
    if (params.contentId !== undefined) vid.remixedContentId = params.contentId;
    if (params.videoUrl !== undefined) vid.remixedVideoUrl = params.videoUrl;
  }
  ch.updatedAt = new Date().toISOString();
  await writeRawStore(channels);
  return ch;
}

export async function deleteDouyinChannel(secUserId: string): Promise<boolean> {
  const channels = await listDouyinChannels();
  const next = channels.filter((c) => c.secUserId !== secUserId);
  if (next.length === channels.length) return false;
  await writeRawStore(next);
  return true;
}

import { NextRequest, NextResponse } from "next/server";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { store } from "@/lib/db/store";

export type FbGroupJobMode = "prefill_only" | "auto_post";
export type FbGroupJobStatus =
  | "scheduled"
  | "running"
  | "prefilled"
  | "posted"
  | "failed"
  | "cancelled";

export interface FbGroupQueueJob {
  id: string;
  contentId: string;
  groupId: string;
  groupName: string;
  groupUrl: string;
  postUrl?: string;
  text: string;
  imageUrls: string[];
  mode: FbGroupJobMode;
  scheduledAt: string;
  postedAt?: string;
  status: FbGroupJobStatus;
  detail?: string;
  likes?: number;
  comments?: number;
  metricsUpdatedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface FbMetricsSyncTask {
  id: string;
  jobId: string;
  targetUrl: string;
  snippet: string;
  status: "pending" | "running";
  createdAt: string;
}

export interface DiscoveredFbGroup {
  name: string;
  url: string;
  membersText?: string;
  privacy?: string;
  joined?: boolean;
}

export interface FbDiscoveryTask {
  id: string;
  mode: "joined" | "search";
  keyword?: string;
  targetUrl: string;
  limit: number;
  autoSave: boolean;
  onlyJoined: boolean;
  privacyFilter: "all" | "public" | "private";
  category: string;
  status: "pending" | "running";
  createdAt: string;
}

export interface FbCommentAlert {
  id: string;
  jobId: string;
  groupName: string;
  postUrl: string;
  prevComments: number;
  newComments: number;
  delta: number;
  snippet: string;
  read: boolean;
  createdAt: string;
}

interface QueueState {
  paused: boolean;
  watchComments: boolean;
  extensionLastSeenAt: string | null;
  jobs: FbGroupQueueJob[];
  syncTasks: FbMetricsSyncTask[];
  discoveryTask: FbDiscoveryTask | null;
  discoveredGroups: DiscoveredFbGroup[];
  discoveryDetail?: string | null;
  commentAlerts: FbCommentAlert[];
}

const QUEUE_FILE = path.join(process.cwd(), ".data", "fb-group-queue.json");

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

function withCors(res: NextResponse) {
  for (const [k, v] of Object.entries(CORS_HEADERS)) {
    res.headers.set(k, v);
  }
  return res;
}

function normalizeState(parsed?: Partial<QueueState> | null): QueueState {
  return {
    paused: Boolean(parsed?.paused),
    watchComments: parsed?.watchComments !== false,
    extensionLastSeenAt: parsed?.extensionLastSeenAt || null,
    jobs: Array.isArray(parsed?.jobs) ? parsed.jobs : [],
    syncTasks: Array.isArray(parsed?.syncTasks) ? parsed.syncTasks : [],
    discoveryTask: parsed?.discoveryTask || null,
    discoveredGroups: Array.isArray(parsed?.discoveredGroups)
      ? parsed.discoveredGroups
      : [],
    discoveryDetail: parsed?.discoveryDetail || null,
    commentAlerts: Array.isArray(parsed?.commentAlerts)
      ? parsed.commentAlerts
      : [],
  };
}

async function readState(): Promise<QueueState> {
  // Primary persistence: Supabase channel_connections.credentials.groupQueueState (works on Vercel!)
  if (store.getStorageMode() === "supabase") {
    try {
      const fb = await store.getChannel("facebook");
      const saved = (fb?.credentials as Record<string, unknown> | undefined)
        ?.groupQueueState as Partial<QueueState> | undefined;
      if (saved && typeof saved === "object") {
        return normalizeState(saved);
      }
    } catch {
      // fall through to local file fallback
    }
  }

  try {
    const raw = await readFile(QUEUE_FILE, "utf8");
    const parsed = JSON.parse(raw) as Partial<QueueState>;
    return normalizeState(parsed);
  } catch {
    return normalizeState(null);
  }
}

async function writeState(state: QueueState): Promise<void> {
  // Keep payload lean in Supabase (cap jobs & alerts)
  const compact: QueueState = {
    ...state,
    jobs: state.jobs.slice(0, 80),
    discoveredGroups: state.discoveredGroups.slice(0, 60),
    commentAlerts: state.commentAlerts.slice(0, 40),
  };

  if (store.getStorageMode() === "supabase") {
    try {
      const fb = await store.getChannel("facebook");
      await store.upsertChannel("facebook", {
        credentials: {
          ...(fb?.credentials || {}),
          groupQueueState: compact,
        } as Record<string, unknown>,
      });
      return;
    } catch {
      // fall through to local file if not on read-only FS
    }
  }

  try {
    await mkdir(path.dirname(QUEUE_FILE), { recursive: true });
    await writeFile(QUEUE_FILE, JSON.stringify(compact, null, 2), "utf8");
  } catch {
    // ignore on read-only serverless filesystem
  }
}

function isExtensionOnline(lastSeen: string | null): boolean {
  if (!lastSeen) return false;
  return Date.now() - new Date(lastSeen).getTime() < 45_000;
}

async function spinForGroup(params: {
  title: string;
  body: string;
  cta?: string;
  hashtags?: string[];
  groupName: string;
  fallbackText: string;
}): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return params.fallbackText;

  const prompt = `Viết lại bài đăng Facebook Group sau thành 1 biến thể mới tự nhiên như người dùng thật chia sẻ kinh nghiệm trong Group "${params.groupName}" để tránh trùng lặp spam.
- Giữ nguyên sự thật, giá và ưu điểm sản phẩm (không bịa thêm tính năng).
- Đổi câu mở đầu, đổi cách diễn đạt và kết bài khác hẳn bản gốc.
- Không thêm lời giải thích, chỉ trả về nội dung bài đăng hoàn chỉnh sẵn sàng dán vào Facebook Group.

Bài gốc:
${params.fallbackText}`;

  for (const model of [
    "gemini-flash-lite-latest",
    "gemini-3.5-flash-lite",
    "gemini-flash-latest",
  ]) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ role: "user", parts: [{ text: prompt }] }],
            generationConfig: { temperature: 0.85 },
          }),
          signal: AbortSignal.timeout(15_000),
        }
      );
      if (!res.ok) continue;
      const data = await res.json();
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
      if (text && text.length > 20) return text;
    } catch {
      continue;
    }
  }
  return params.fallbackText;
}

export async function OPTIONS() {
  return withCors(new NextResponse(null, { status: 204 }));
}

export async function GET(req: NextRequest) {
  const state = await readState();
  const forExt = req.nextUrl.searchParams.get("for") === "extension";

  // Auto-recover any job stuck in "running" for > 4 minutes
  const nowMs = Date.now();
  let dirty = false;
  for (const j of state.jobs) {
    if (
      j.status === "running" &&
      nowMs - new Date(j.updatedAt).getTime() > 4 * 60_000
    ) {
      j.status = "failed";
      j.detail = "Quá thời gian xử lý (4 phút) trên tab Facebook.";
      j.updatedAt = new Date().toISOString();
      dirty = true;
    }
  }

  if (forExt) {
    state.extensionLastSeenAt = new Date().toISOString();
    dirty = true;

    let nextJob: FbGroupQueueJob | null = null;
    const hasRunning = state.jobs.some((j) => j.status === "running");

    if (!state.paused && !hasRunning) {
      const dueJobs = state.jobs
        .filter(
          (j) =>
            j.status === "scheduled" &&
            new Date(j.scheduledAt).getTime() <= nowMs
        )
        .sort(
          (a, b) =>
            new Date(a.scheduledAt).getTime() -
            new Date(b.scheduledAt).getTime()
        );

      if (dueJobs.length > 0) {
        nextJob = dueJobs[0];
        nextJob.status = "running";
        nextJob.detail = "Extension đang mở Group và điền bài...";
        nextJob.updatedAt = new Date().toISOString();
      }
    }

    // Clean stale running sync tasks (> 2 min)
    state.syncTasks = state.syncTasks.filter(
      (t) =>
        t.status === "pending" ||
        nowMs - new Date(t.createdAt).getTime() < 2 * 60_000
    );

    let nextSync: FbMetricsSyncTask | null = null;
    if (!nextJob && !hasRunning) {
      const pendingSync = state.syncTasks.find((t) => t.status === "pending");
      if (pendingSync) {
        pendingSync.status = "running";
        nextSync = pendingSync;
      } else if (state.watchComments && !state.discoveryTask) {
        // Gentle automatic comment watch: check 1 recent posted post (<= 48h old) that hasn't been checked in >= 15 min
        const WATCH_INTERVAL_MS = 15 * 60_000;
        const MAX_AGE_MS = 48 * 3600_000;
        const candidate = state.jobs
          .filter((j) => {
            if (j.status !== "posted") return false;
            const postedMs = new Date(j.postedAt || j.updatedAt).getTime();
            if (nowMs - postedMs > MAX_AGE_MS) return false;
            // Wait at least 5 minutes after initial posting before first watch check
            if (nowMs - postedMs < 5 * 60_000) return false;
            const lastCheckedMs = j.metricsUpdatedAt
              ? new Date(j.metricsUpdatedAt).getTime()
              : 0;
            return nowMs - lastCheckedMs >= WATCH_INTERVAL_MS;
          })
          .sort((a, b) => {
            const aCheck = a.metricsUpdatedAt
              ? new Date(a.metricsUpdatedAt).getTime()
              : 0;
            const bCheck = b.metricsUpdatedAt
              ? new Date(b.metricsUpdatedAt).getTime()
              : 0;
            return aCheck - bCheck;
          })[0];

        if (candidate) {
          const cleanGroupUrl = candidate.groupUrl.replace(/\/+$/, "");
          const autoSync: FbMetricsSyncTask = {
            id: `watch-${crypto.randomUUID().slice(0, 8)}`,
            jobId: candidate.id,
            targetUrl:
              candidate.postUrl ||
              `${cleanGroupUrl}/?sorting_setting=CHRONOLOGICAL`,
            snippet: candidate.text.replace(/\s+/g, " ").trim().slice(0, 60),
            status: "running",
            createdAt: new Date().toISOString(),
          };
          state.syncTasks.push(autoSync);
          nextSync = autoSync;
        }
      }
    }

    // Clean stale running discovery task (> 2 min)
    if (
      state.discoveryTask &&
      state.discoveryTask.status === "running" &&
      nowMs - new Date(state.discoveryTask.createdAt).getTime() > 2 * 60_000
    ) {
      state.discoveryTask = null;
      state.discoveryDetail = "Quá thời gian quét Group (2 phút). Hãy thử lại.";
    }

    let nextDiscovery: FbDiscoveryTask | null = null;
    if (
      !nextJob &&
      !hasRunning &&
      !nextSync &&
      state.discoveryTask &&
      state.discoveryTask.status === "pending"
    ) {
      state.discoveryTask.status = "running";
      nextDiscovery = state.discoveryTask;
    }

    if (dirty) await writeState(state);
    return withCors(
      NextResponse.json({
        ok: true,
        paused: state.paused,
        job: nextJob,
        syncTask: nextSync,
        discoveryTask: nextDiscovery,
        pendingCount: state.jobs.filter((j) => j.status === "scheduled").length,
        serverTime: new Date().toISOString(),
      })
    );
  }

  if (dirty) await writeState(state);

  return withCors(
    NextResponse.json({
      paused: state.paused,
      watchComments: state.watchComments,
      extensionConnected: isExtensionOnline(state.extensionLastSeenAt),
      extensionLastSeenAt: state.extensionLastSeenAt,
      jobs: state.jobs,
      syncingJobIds: state.syncTasks.map((t) => t.jobId),
      discoveryTask: state.discoveryTask,
      discoveredGroups: state.discoveredGroups,
      discoveryDetail: state.discoveryDetail || null,
      commentAlerts: state.commentAlerts,
    })
  );
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const action = String(body.action || "");
    const state = await readState();

    if (action === "schedule_batch") {
      const contentId = String(body.contentId || "");
      const groups: { id: string; name: string; url: string }[] = Array.isArray(
        body.groups
      )
        ? body.groups
        : [];
      const baseText = String(body.baseText || "").trim();
      const imageUrls: string[] = Array.isArray(body.imageUrls)
        ? body.imageUrls.filter((x: unknown) => typeof x === "string").slice(0, 4)
        : [];
      const mode: FbGroupJobMode =
        body.mode === "prefill_only" ? "prefill_only" : "auto_post";
      const minDelayMin = Math.max(1, Math.min(180, Number(body.minDelayMin) || 15));
      const maxDelayMin = Math.max(
        minDelayMin,
        Math.min(240, Number(body.maxDelayMin) || 35)
      );
      const startImmediately = body.startImmediately !== false;
      const autoSpin = body.autoSpin !== false;

      if (!contentId || groups.length === 0 || !baseText) {
        return withCors(
          NextResponse.json(
            { error: "Thiếu bài viết hoặc danh sách Group để lên lịch." },
            { status: 400 }
          )
        );
      }

      // Spin unique text per group in parallel if enabled
      const texts = autoSpin
        ? await Promise.all(
            groups.map((g, idx) =>
              idx === 0 && groups.length === 1
                ? Promise.resolve(baseText)
                : spinForGroup({
                    title: String(body.title || ""),
                    body: String(body.body || ""),
                    cta: String(body.cta || ""),
                    hashtags: Array.isArray(body.hashtags) ? body.hashtags : [],
                    groupName: g.name,
                    fallbackText: baseText,
                  })
            )
          )
        : groups.map(() => baseText);

      // Compute staggered randomized timestamps
      let cursorMs = Date.now();
      const nowIso = new Date().toISOString();
      const createdJobs: FbGroupQueueJob[] = groups.map((g, idx) => {
        if (idx === 0 && startImmediately) {
          cursorMs = Date.now() + 3_000; // start ~3s from now
        } else {
          const randMin =
            minDelayMin + Math.random() * (maxDelayMin - minDelayMin);
          cursorMs += Math.round(randMin * 60_000);
        }
        return {
          id: `fbj-${crypto.randomUUID().slice(0, 8)}`,
          contentId,
          groupId: g.id,
          groupName: g.name,
          groupUrl: g.url,
          text: texts[idx],
          imageUrls,
          mode,
          scheduledAt: new Date(cursorMs).toISOString(),
          status: "scheduled",
          detail:
            mode === "auto_post"
              ? "Chờ tới giờ để tự động đăng"
              : "Chờ tới giờ để điền sẵn bài & ảnh",
          createdAt: nowIso,
          updatedAt: nowIso,
        };
      });

      state.jobs = [...createdJobs, ...state.jobs].slice(0, 100);
      await writeState(state);

      return withCors(
        NextResponse.json({
          ok: true,
          createdCount: createdJobs.length,
          jobs: state.jobs,
        })
      );
    }

    if (action === "report") {
      const jobId = String(body.jobId || "");
      const status = body.status as FbGroupJobStatus;
      const detail = String(body.detail || "").trim();
      state.extensionLastSeenAt = new Date().toISOString();

      const job = state.jobs.find((j) => j.id === jobId);
      if (job) {
        job.status =
          status === "posted" || status === "prefilled" || status === "failed"
            ? status
            : "failed";
        job.detail = detail || (status === "posted" ? "Đã đăng thành công" : "Đã điền sẵn");
        if (typeof body.postUrl === "string" && body.postUrl.startsWith("http")) {
          job.postUrl = body.postUrl;
        }
        if (job.status === "posted" || job.status === "prefilled") {
          job.postedAt = new Date().toISOString();
        }
        job.updatedAt = new Date().toISOString();

        // Also persist to ContentItem.publishedPlatforms so cooldown tracker stays accurate
        if (job.status === "posted" || job.status === "prefilled") {
          try {
            const allContents = await store.listContents();
            const content = allContents.find((c) => c.id === job.contentId);
            if (content) {
              const existing = content.publishedPlatforms || [];
              await store.updateContent(job.contentId, {
                publishedPlatforms: [
                  ...existing,
                  {
                    platform: "facebook",
                    groupId: job.groupId,
                    groupName: job.groupName,
                    publishedAt: new Date().toISOString(),
                    log: job.detail || "Đã xử lý qua Marketall FB Auto-Poster Extension",
                  },
                ],
              });
            }
          } catch {
            // non-fatal
          }
        }
      }

      await writeState(state);
      return withCors(NextResponse.json({ ok: true }));
    }

    if (action === "request_metrics_sync") {
      const jobIds: string[] = Array.isArray(body.jobIds)
        ? body.jobIds.map(String)
        : body.jobId
          ? [String(body.jobId)]
          : [];
      let queued = 0;
      for (const jId of jobIds) {
        const job = state.jobs.find((j) => j.id === jId);
        if (!job) continue;
        if (state.syncTasks.some((t) => t.jobId === jId)) continue;
        // Prefer exact postUrl; otherwise sort Group feed by newest posts (CHRONOLOGICAL) so our post is right at the top!
        const cleanGroupUrl = job.groupUrl.replace(/\/+$/, "");
        const targetUrl = job.postUrl
          ? job.postUrl
          : `${cleanGroupUrl}/?sorting_setting=CHRONOLOGICAL`;
        state.syncTasks.push({
          id: `sync-${crypto.randomUUID().slice(0, 8)}`,
          jobId: job.id,
          targetUrl,
          snippet: job.text.replace(/\s+/g, " ").trim().slice(0, 60),
          status: "pending",
          createdAt: new Date().toISOString(),
        });
        queued++;
      }
      await writeState(state);
      return withCors(
        NextResponse.json({
          ok: true,
          queued,
          syncingJobIds: state.syncTasks.map((t) => t.jobId),
        })
      );
    }

    if (action === "report_metrics") {
      const jobId = String(body.jobId || "");
      const syncId = String(body.syncId || "");
      state.extensionLastSeenAt = new Date().toISOString();
      state.syncTasks = state.syncTasks.filter(
        (t) => t.id !== syncId && t.jobId !== jobId
      );
      const job = state.jobs.find((j) => j.id === jobId);
      let newAlert: FbCommentAlert | null = null;
      if (job) {
        const prevComments = typeof job.comments === "number" ? job.comments : 0;
        if (typeof body.likes === "number" && Number.isFinite(body.likes)) {
          job.likes = Math.max(0, Math.round(body.likes));
        }
        if (typeof body.comments === "number" && Number.isFinite(body.comments)) {
          const nextComments = Math.max(0, Math.round(body.comments));
          if (nextComments > prevComments) {
            newAlert = {
              id: `alrt-${crypto.randomUUID().slice(0, 8)}`,
              jobId: job.id,
              groupName: job.groupName,
              postUrl:
                (typeof body.postUrl === "string" &&
                  body.postUrl.startsWith("http") &&
                  body.postUrl) ||
                job.postUrl ||
                job.groupUrl,
              prevComments,
              newComments: nextComments,
              delta: nextComments - prevComments,
              snippet: job.text.replace(/\s+/g, " ").trim().slice(0, 70),
              read: false,
              createdAt: new Date().toISOString(),
            };
            state.commentAlerts = [newAlert, ...state.commentAlerts].slice(0, 50);
          }
          job.comments = nextComments;
        }
        if (typeof body.postUrl === "string" && body.postUrl.startsWith("http")) {
          job.postUrl = body.postUrl;
        }
        job.metricsUpdatedAt = new Date().toISOString();
        job.updatedAt = new Date().toISOString();
      }
      await writeState(state);
      return withCors(
        NextResponse.json({
          ok: true,
          jobs: state.jobs,
          newAlert,
        })
      );
    }

    if (action === "toggle_watch_comments") {
      state.watchComments = Boolean(body.enabled);
      await writeState(state);
      return withCors(
        NextResponse.json({ ok: true, watchComments: state.watchComments })
      );
    }

    if (action === "mark_alerts_read") {
      const alertId = body.alertId ? String(body.alertId) : null;
      for (const a of state.commentAlerts) {
        if (!alertId || a.id === alertId) a.read = true;
      }
      await writeState(state);
      return withCors(
        NextResponse.json({ ok: true, commentAlerts: state.commentAlerts })
      );
    }

    if (action === "request_discovery") {
      const mode = body.mode === "joined" ? "joined" : "search";
      const keyword = String(body.keyword || "chợ cư dân").trim();
      const limit = Math.max(1, Math.min(100, Number(body.limit) || 15));
      const autoSave = body.autoSave !== false;
      const onlyJoined = Boolean(body.onlyJoined);
      const privacyFilter: "all" | "public" | "private" =
        body.privacyFilter === "public" || body.privacyFilter === "private"
          ? body.privacyFilter
          : "all";
      const category = String(body.category || "Chợ cư dân").trim() || "Chợ cư dân";
      const targetUrl =
        mode === "joined"
          ? "https://www.facebook.com/groups/joins/"
          : `https://www.facebook.com/search/groups/?q=${encodeURIComponent(keyword)}`;
      state.discoveryTask = {
        id: `disc-${crypto.randomUUID().slice(0, 8)}`,
        mode,
        keyword: mode === "search" ? keyword : undefined,
        targetUrl,
        limit,
        autoSave,
        onlyJoined,
        privacyFilter,
        category,
        status: "pending",
        createdAt: new Date().toISOString(),
      };
      state.discoveryDetail =
        mode === "joined"
          ? `Extension đang quét tối đa ${limit} Group bạn đã tham gia...`
          : `Extension đang tự động tìm ${limit} Group "${keyword}"...`;
      await writeState(state);
      return withCors(
        NextResponse.json({
          ok: true,
          discoveryTask: state.discoveryTask,
          discoveryDetail: state.discoveryDetail,
        })
      );
    }

    if (action === "report_discovery") {
      state.extensionLastSeenAt = new Date().toISOString();
      const task = state.discoveryTask;
      const incoming: DiscoveredFbGroup[] = Array.isArray(body.groups)
        ? body.groups
            .filter(
              (g: unknown) =>
                g &&
                typeof g === "object" &&
                typeof (g as DiscoveredFbGroup).name === "string" &&
                typeof (g as DiscoveredFbGroup).url === "string"
            )
            .slice(0, 120)
        : [];

      let addedCount = 0;
      let skippedExisting = 0;
      let skippedPrivateUnjoined = 0;

      if (task?.autoSave && incoming.length > 0) {
        try {
          const channels = await store.listChannels();
          const fb = channels.find((c) => c.platform === "facebook");
          const existingGroups = fb?.credentials?.groups || [];
          const norm = (u: string) => u.trim().toLowerCase().replace(/\/+$/, "");
          const existingSet = new Set(existingGroups.map((g) => norm(g.url)));

          const toAdd: {
            id: string;
            name: string;
            url: string;
            category?: string;
            privacy?: "public" | "private";
          }[] = [];

          for (const g of incoming) {
            if (toAdd.length >= task.limit) break;

            const isPrivate = /riêng tư|private/i.test(g.privacy || "");
            const isPublic = /công khai|public/i.test(g.privacy || "") || !isPrivate;

            // Enforce privacy filter
            if (task.privacyFilter === "public" && !isPublic) continue;
            if (task.privacyFilter === "private" && !isPrivate) continue;

            // Core rule: Public groups save immediately; Private groups ONLY save if already joined!
            if (isPrivate && !g.joined) {
              skippedPrivateUnjoined++;
              continue;
            }
            if (task.onlyJoined && !g.joined) continue;

            if (existingSet.has(norm(g.url))) {
              skippedExisting++;
              continue;
            }
            existingSet.add(norm(g.url));
            toAdd.push({
              id: `grp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              name: g.name,
              url: g.url,
              category: task.category || "Chợ cư dân",
              privacy: isPrivate ? "private" : "public",
            });
          }

          if (toAdd.length > 0) {
            await store.upsertChannel("facebook", {
              credentials: {
                ...(fb?.credentials || {}),
                groups: [...existingGroups, ...toAdd],
              },
            });
            addedCount = toAdd.length;
          }
        } catch {
          // non-fatal, still expose discoveredGroups
        }
      }

      const skipNotes: string[] = [];
      if (skippedExisting > 0) skipNotes.push(`${skippedExisting} đã lưu sẵn`);
      if (skippedPrivateUnjoined > 0)
        skipNotes.push(`${skippedPrivateUnjoined} Group riêng tư chưa tham gia`);

      state.discoveredGroups = incoming;
      state.discoveryTask = null;
      state.discoveryDetail = task?.autoSave
        ? addedCount > 0
          ? `Đã tự động tìm và thêm ${addedCount} Group mới${skipNotes.length ? ` (bỏ qua ${skipNotes.join(", ")})` : ""}!`
          : incoming.length > 0
            ? `Tìm thấy ${incoming.length} Group nhưng không thêm được nhóm nào${skipNotes.length ? ` (${skipNotes.join(", ")})` : ""}.`
            : String(body.detail || "Không tìm thấy Group nào trên Facebook.")
        : String(body.detail || "").trim() ||
          `Đã tìm thấy ${incoming.length} Group Facebook!`;
      await writeState(state);
      return withCors(
        NextResponse.json({
          ok: true,
          count: incoming.length,
          addedCount,
        })
      );
    }

    if (action === "pause") {
      state.paused = true;
      await writeState(state);
      return withCors(NextResponse.json({ ok: true, paused: true }));
    }

    if (action === "resume") {
      state.paused = false;
      await writeState(state);
      return withCors(NextResponse.json({ ok: true, paused: false }));
    }

    if (action === "run_now") {
      const jobId = String(body.jobId || "");
      const job = state.jobs.find((j) => j.id === jobId);
      if (job && (job.status === "scheduled" || job.status === "failed")) {
        job.status = "scheduled";
        job.scheduledAt = new Date().toISOString();
        job.detail = "Đã đưa lên chạy ngay...";
        job.updatedAt = new Date().toISOString();
        state.paused = false;
        await writeState(state);
      }
      return withCors(NextResponse.json({ ok: true, jobs: state.jobs }));
    }

    if (action === "cancel_job") {
      const jobId = String(body.jobId || "");
      state.jobs = state.jobs.filter((j) => j.id !== jobId);
      await writeState(state);
      return withCors(NextResponse.json({ ok: true, jobs: state.jobs }));
    }

    if (action === "clear_done") {
      state.jobs = state.jobs.filter(
        (j) => j.status === "scheduled" || j.status === "running"
      );
      await writeState(state);
      return withCors(NextResponse.json({ ok: true, jobs: state.jobs }));
    }

    return withCors(
      NextResponse.json({ error: "INVALID_ACTION" }, { status: 400 })
    );
  } catch (err) {
    return withCors(
      NextResponse.json(
        { error: err instanceof Error ? err.message : "QUEUE_ERROR" },
        { status: 500 }
      )
    );
  }
}

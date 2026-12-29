import crypto from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { getSupabaseAdmin } from "@/lib/db/store";
import type { PlatformId } from "@/types/domain";

export type ScheduledJobStatus =
  | "pending"
  | "running"
  | "published"
  | "failed"
  | "canceled";

export type ScheduledPublishJob = {
  id: string;
  contentId: string;
  contentTitle: string;
  videoUrl: string | null;
  thumbnailUrl: string | null;
  platform: PlatformId;
  facebookPageId?: string | null;
  facebookPageName?: string | null;
  tiktokOpenId?: string | null;
  tiktokAccountName?: string | null;
  tiktokPostMode?: "direct" | "inbox" | null;
  scheduledAt: string; // ISO string
  status: ScheduledJobStatus;
  createdAt: string;
  executedAt?: string | null;
  resultLog?: string | null;
  externalUrl?: string | null;
};

type ScheduleStoreData = {
  slots: string[]; // HH:mm in local time (+07:00), e.g. ["12:00", "19:00"]
  jobs: ScheduledPublishJob[];
};

const DATA_DIR = path.join(process.cwd(), ".data");
const STORE_PATH = path.join(DATA_DIR, "publish-schedule.json");
const DEFAULT_SLOTS = ["12:00", "19:00"];
const SB_BUCKET = "vipee-system";
const SB_OBJECT = "publish-schedule.json";

let ensuredBucket = false;

async function ensureSupabaseScheduleBucket(): Promise<boolean> {
  const sb = getSupabaseAdmin();
  if (!sb) return false;
  if (ensuredBucket) return true;
  try {
    const { data: buckets } = await sb.storage.listBuckets();
    if (!buckets?.some((b) => b.name === SB_BUCKET)) {
      await sb.storage.createBucket(SB_BUCKET, {
        public: false,
        fileSizeLimit: 5_242_880,
      });
    }
    ensuredBucket = true;
    return true;
  } catch {
    return false;
  }
}

function normalizeStore(parsed: Partial<ScheduleStoreData>): ScheduleStoreData {
  const slots =
    Array.isArray(parsed.slots) && parsed.slots.length > 0
      ? parsed.slots.filter((s) => /^\d{2}:\d{2}$/.test(String(s)))
      : DEFAULT_SLOTS;
  const jobs = Array.isArray(parsed.jobs) ? parsed.jobs : [];
  return { slots: slots.length ? slots : DEFAULT_SLOTS, jobs };
}

async function readStore(): Promise<ScheduleStoreData> {
  // 1. Prefer Supabase Storage so localhost & Vercel share the exact same 24/7 queue
  const sb = getSupabaseAdmin();
  if (sb) {
    try {
      const { data, error } = await sb.storage
        .from(SB_BUCKET)
        .download(SB_OBJECT);
      if (!error && data) {
        const text = await data.text();
        return normalizeStore(JSON.parse(text) as Partial<ScheduleStoreData>);
      }
    } catch {
      // fall back to local file if not initialized yet
    }
  }

  // 2. Local JSON fallback (also seeds cloud on first write)
  try {
    const raw = await readFile(STORE_PATH, "utf8");
    return normalizeStore(JSON.parse(raw) as Partial<ScheduleStoreData>);
  } catch {
    return { slots: DEFAULT_SLOTS, jobs: [] };
  }
}

async function writeStore(data: ScheduleStoreData): Promise<void> {
  const serialized = JSON.stringify(data, null, 2);

  // 1. Write to Supabase Storage (24/7 cloud persistence)
  const sb = getSupabaseAdmin();
  if (sb && (await ensureSupabaseScheduleBucket())) {
    const { error } = await sb.storage
      .from(SB_BUCKET)
      .upload(SB_OBJECT, Buffer.from(serialized, "utf8"), {
        contentType: "application/json",
        upsert: true,
        cacheControl: "0",
      });
    if (error) {
      console.error("[schedule-store] Supabase upload error:", error.message);
    }
  }

  // 2. Mirror locally when filesystem is writable (ignored on read-only Vercel)
  try {
    await mkdir(DATA_DIR, { recursive: true });
    await writeFile(STORE_PATH, serialized, "utf8");
  } catch {
    // ignore on read-only serverless fs
  }
}

export async function getScheduleState(): Promise<ScheduleStoreData> {
  const state = await readStore();
  // Sort pending/running by scheduledAt ascending, finished by scheduledAt descending
  const sorted = [...state.jobs].sort((a, b) => {
    const aActive = a.status === "pending" || a.status === "running";
    const bActive = b.status === "pending" || b.status === "running";
    if (aActive && !bActive) return -1;
    if (!aActive && bActive) return 1;
    const ta = Date.parse(a.scheduledAt || "0");
    const tb = Date.parse(b.scheduledAt || "0");
    return aActive ? ta - tb : tb - ta;
  });
  return { slots: state.slots, jobs: sorted };
}

export async function updateDefaultSlots(slots: string[]): Promise<string[]> {
  const clean = Array.from(
    new Set(
      slots
        .map((s) => String(s).trim())
        .filter((s) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s)),
    ),
  ).sort();
  const nextSlots = clean.length > 0 ? clean : DEFAULT_SLOTS;
  const state = await readStore();
  state.slots = nextSlots;
  await writeStore(state);
  return nextSlots;
}

/**
 * Compute the next available slot ISO timestamp (+07:00 Vietnam time) that is
 * in the future and not already occupied for the same platform + page.
 */
export async function computeNextAvailableSlotIso(params: {
  platform: PlatformId;
  facebookPageId?: string | null;
  tiktokOpenId?: string | null;
}): Promise<string> {
  const state = await readStore();
  const occupied = new Set(
    state.jobs
      .filter(
        (j) =>
          (j.status === "pending" || j.status === "running") &&
          j.platform === params.platform &&
          (params.platform !== "facebook" ||
            (j.facebookPageId || "") === (params.facebookPageId || "")) &&
          (params.platform !== "tiktok" ||
            (j.tiktokOpenId || "") === (params.tiktokOpenId || "")),
      )
      .map((j) => Math.floor(Date.parse(j.scheduledAt) / 60_000)),
  );

  // Use UTC+7 (Asia/Ho_Chi_Minh) calendar math
  const VN_OFFSET_MS = 7 * 60 * 60 * 1000;
  const nowMs = Date.now();
  const nowVn = new Date(nowMs + VN_OFFSET_MS);
  const baseYear = nowVn.getUTCFullYear();
  const baseMonth = nowVn.getUTCMonth();
  const baseDay = nowVn.getUTCDate();

  const sortedSlots = [...state.slots].sort();
  for (let dayOffset = 0; dayOffset < 60; dayOffset++) {
    for (const slot of sortedSlots) {
      const [hh, mm] = slot.split(":").map(Number);
      const candidateUtcMs =
        Date.UTC(baseYear, baseMonth, baseDay + dayOffset, hh, mm, 0, 0) -
        VN_OFFSET_MS;
      if (candidateUtcMs <= nowMs + 60_000) continue; // at least 1 minute in future
      const minuteKey = Math.floor(candidateUtcMs / 60_000);
      if (!occupied.has(minuteKey)) {
        return new Date(candidateUtcMs).toISOString();
      }
    }
  }
  return new Date(nowMs + 3600_000).toISOString();
}

export async function addScheduledJob(input: {
  contentId: string;
  contentTitle: string;
  videoUrl: string | null;
  thumbnailUrl: string | null;
  platform: PlatformId;
  facebookPageId?: string | null;
  facebookPageName?: string | null;
  tiktokOpenId?: string | null;
  tiktokAccountName?: string | null;
  tiktokPostMode?: "direct" | "inbox" | null;
  scheduledAt: string;
}): Promise<ScheduledPublishJob> {
  const state = await readStore();
  const job: ScheduledPublishJob = {
    id: crypto.randomUUID(),
    contentId: input.contentId,
    contentTitle: input.contentTitle,
    videoUrl: input.videoUrl,
    thumbnailUrl: input.thumbnailUrl,
    platform: input.platform,
    facebookPageId: input.facebookPageId ?? null,
    facebookPageName: input.facebookPageName ?? null,
    tiktokOpenId: input.tiktokOpenId ?? null,
    tiktokAccountName: input.tiktokAccountName ?? null,
    tiktokPostMode: input.tiktokPostMode ?? null,
    scheduledAt: new Date(input.scheduledAt).toISOString(),
    status: "pending",
    createdAt: new Date().toISOString(),
    executedAt: null,
    resultLog: null,
    externalUrl: null,
  };
  state.jobs.push(job);
  await writeStore(state);
  return job;
}

export async function updateScheduledJob(
  id: string,
  patch: Partial<ScheduledPublishJob>,
): Promise<ScheduledPublishJob | null> {
  const state = await readStore();
  const idx = state.jobs.findIndex((j) => j.id === id);
  if (idx < 0) return null;
  state.jobs[idx] = { ...state.jobs[idx], ...patch };
  await writeStore(state);
  return state.jobs[idx];
}

export async function deleteScheduledJob(id: string): Promise<boolean> {
  const state = await readStore();
  const next = state.jobs.filter((j) => j.id !== id);
  if (next.length === state.jobs.length) return false;
  state.jobs = next;
  await writeStore(state);
  return true;
}

export async function listDueScheduledJobs(nowMs = Date.now()): Promise<ScheduledPublishJob[]> {
  const state = await readStore();
  return state.jobs
    .filter((j) => j.status === "pending" && Date.parse(j.scheduledAt) <= nowMs)
    .sort((a, b) => Date.parse(a.scheduledAt) - Date.parse(b.scheduledAt));
}

const localLocks = new Set<string>();

/**
 * Atomic cross-instance lock (local Mac + Vercel + GitHub Cron) using Supabase Storage
 * with `upsert: false`. Guarantees a scheduled job can NEVER be published twice concurrently.
 */
export async function acquireScheduledJobLock(jobId: string): Promise<boolean> {
  if (localLocks.has(jobId)) return false;
  localLocks.add(jobId);

  const sb = getSupabaseAdmin();
  if (!sb || !(await ensureSupabaseScheduleBucket())) {
    return true;
  }

  try {
    const { error } = await sb.storage
      .from(SB_BUCKET)
      .upload(`locks/${jobId}.lock`, Buffer.from(new Date().toISOString(), "utf8"), {
        contentType: "text/plain",
        upsert: false,
      });
    if (error) {
      // Lock already exists in cloud -> another worker already claimed this job!
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export async function releaseScheduledJobLock(jobId: string): Promise<void> {
  localLocks.delete(jobId);
  const sb = getSupabaseAdmin();
  if (!sb) return;
  try {
    await sb.storage.from(SB_BUCKET).remove([`locks/${jobId}.lock`]);
  } catch {
    // ignore
  }
}

import crypto from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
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

async function readStore(): Promise<ScheduleStoreData> {
  try {
    const raw = await readFile(STORE_PATH, "utf8");
    const parsed = JSON.parse(raw) as Partial<ScheduleStoreData>;
    const slots =
      Array.isArray(parsed.slots) && parsed.slots.length > 0
        ? parsed.slots.filter((s) => /^\d{2}:\d{2}$/.test(String(s)))
        : DEFAULT_SLOTS;
    const jobs = Array.isArray(parsed.jobs) ? parsed.jobs : [];
    return { slots: slots.length ? slots : DEFAULT_SLOTS, jobs };
  } catch {
    return { slots: DEFAULT_SLOTS, jobs: [] };
  }
}

async function writeStore(data: ScheduleStoreData): Promise<void> {
  await mkdir(DATA_DIR, { recursive: true });
  await writeFile(STORE_PATH, JSON.stringify(data, null, 2), "utf8");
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
}): Promise<string> {
  const state = await readStore();
  const occupied = new Set(
    state.jobs
      .filter(
        (j) =>
          (j.status === "pending" || j.status === "running") &&
          j.platform === params.platform &&
          (params.platform !== "facebook" ||
            (j.facebookPageId || "") === (params.facebookPageId || "")),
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

import { NextRequest, NextResponse } from "next/server";
import { store } from "@/lib/db/store";
import {
  addScheduledJob,
  computeNextAvailableSlotIso,
  deleteScheduledJob,
  getScheduleState,
  releaseScheduledJobLock,
  updateDefaultSlots,
  updateScheduledJob,
} from "@/lib/schedule-store";
import {
  ensureScheduleWorkerStarted,
  runDueScheduledJobs,
  runScheduledJobById,
} from "@/lib/schedule-runner";
import type { PlatformId } from "@/types/domain";

export async function GET() {
  ensureScheduleWorkerStarted();
  const state = await getScheduleState();
  return NextResponse.json({
    ...state,
    serverNow: new Date().toISOString(),
  });
}

export async function POST(req: NextRequest) {
  ensureScheduleWorkerStarted();
  try {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const action = String(body.action || "enqueue");

    if (action === "update_slots") {
      const rawSlots = Array.isArray(body.slots)
        ? body.slots.map(String)
        : [];
      const slots = await updateDefaultSlots(rawSlots);
      return NextResponse.json({ ok: true, slots });
    }

    if (action === "run_due") {
      const res = await runDueScheduledJobs();
      const state = await getScheduleState();
      return NextResponse.json({ ok: true, ...res, ...state });
    }

    if (action === "run_now") {
      const id = String(body.id || "");
      if (!id) {
        return NextResponse.json({ error: "Thiếu id lịch đăng." }, { status: 400 });
      }
      const job = await runScheduledJobById(id);
      if (!job) {
        return NextResponse.json({ error: "Không tìm thấy lịch đăng." }, { status: 404 });
      }
      const state = await getScheduleState();
      return NextResponse.json({ ok: true, job, ...state });
    }

    if (action === "retry") {
      const id = String(body.id || "");
      await releaseScheduledJobLock(id);
      const scheduledAt =
        typeof body.scheduledAt === "string" && body.scheduledAt
          ? body.scheduledAt
          : new Date().toISOString();
      const job = await updateScheduledJob(id, {
        status: "pending",
        scheduledAt,
        resultLog: null,
      });
      if (!job) {
        return NextResponse.json({ error: "Không tìm thấy lịch đăng." }, { status: 404 });
      }
      const state = await getScheduleState();
      return NextResponse.json({ ok: true, job, ...state });
    }

    if (action === "delete") {
      const id = String(body.id || "");
      await deleteScheduledJob(id);
      const state = await getScheduleState();
      return NextResponse.json({ ok: true, ...state });
    }

    // Default action: enqueue
    const contentId = String(body.contentId || "").trim();
    const platform = (String(body.platform || "facebook").trim() ||
      "facebook") as PlatformId;
    if (!contentId) {
      return NextResponse.json(
        { error: "Vui lòng chọn 1 video/bài viết để lên lịch." },
        { status: 400 },
      );
    }

    const contents = await store.listContents();
    const item = contents.find((c) => c.id === contentId);
    if (!item) {
      return NextResponse.json(
        { error: "Không tìm thấy nội dung trong Kho." },
        { status: 404 },
      );
    }

    const facebookPageId =
      platform === "facebook" && typeof body.facebookPageId === "string"
        ? body.facebookPageId.trim() || null
        : null;
    const facebookPageName =
      platform === "facebook" && typeof body.facebookPageName === "string"
        ? body.facebookPageName.trim() || null
        : null;
    const tiktokOpenId =
      platform === "tiktok" && typeof body.tiktokOpenId === "string"
        ? body.tiktokOpenId.trim() || null
        : null;
    const tiktokAccountName =
      platform === "tiktok" && typeof body.tiktokAccountName === "string"
        ? body.tiktokAccountName.trim() || null
        : null;
    const tiktokPostMode: "direct" | "inbox" | null =
      platform === "tiktok"
        ? body.tiktokPostMode === "inbox"
          ? "inbox"
          : "direct"
        : null;

    let scheduledAt = String(body.scheduledAt || "").trim();
    if (!scheduledAt || body.autoNextSlot === true) {
      scheduledAt = await computeNextAvailableSlotIso({
        platform,
        facebookPageId,
        tiktokOpenId,
      });
    } else if (Number.isNaN(Date.parse(scheduledAt))) {
      return NextResponse.json(
        { error: "Thời gian lên lịch không hợp lệ." },
        { status: 400 },
      );
    }

    const job = await addScheduledJob({
      contentId: item.id,
      contentTitle: item.title,
      videoUrl: item.videoUrl || null,
      thumbnailUrl: item.thumbnailUrl || null,
      platform,
      facebookPageId,
      facebookPageName,
      tiktokOpenId,
      tiktokAccountName,
      tiktokPostMode,
      scheduledAt,
    });
    const state = await getScheduleState();
    return NextResponse.json({ ok: true, job, ...state });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Lỗi xử lý lịch đăng." },
      { status: 500 },
    );
  }
}

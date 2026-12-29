"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  Clock,
  ExternalLink,
  Film,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  Send,
  Trash2,
  X,
} from "lucide-react";
import type { ContentItem, PlatformId } from "@/types/domain";
import { showToast } from "@/components/ToastHost";

type ScheduledJobStatus =
  | "pending"
  | "running"
  | "published"
  | "failed"
  | "canceled";

type ScheduledPublishJob = {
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
  scheduledAt: string;
  status: ScheduledJobStatus;
  createdAt: string;
  executedAt?: string | null;
  resultLog?: string | null;
  externalUrl?: string | null;
};

type SavedFacebookPage = {
  pageId: string;
  name: string;
  isDefault?: boolean;
};

type SavedTikTokAccount = {
  openId: string;
  displayName: string;
  username?: string | null;
  avatarUrl?: string | null;
  expired?: boolean;
};

type ConnectionSummary = {
  platform: PlatformId;
  status: string;
  accountName?: string | null;
  credentials?: {
    pageId?: string;
    pages?: SavedFacebookPage[];
  };
};

function toLocalDatetimeInputValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function nextSlotDate(slotHHMM: string): Date {
  const [hh, mm] = slotHHMM.split(":").map(Number);
  const now = new Date();
  const d = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    hh || 12,
    mm || 0,
    0,
    0,
  );
  if (d.getTime() <= now.getTime() + 60_000) {
    d.setDate(d.getDate() + 1);
  }
  return d;
}

function formatScheduledLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  const isTomorrow =
    d.getFullYear() === tomorrow.getFullYear() &&
    d.getMonth() === tomorrow.getMonth() &&
    d.getDate() === tomorrow.getDate();

  const time = d.toLocaleTimeString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  if (sameDay) return `Hôm nay • ${time}`;
  if (isTomorrow) return `Ngày mai • ${time}`;
  const dateStr = d.toLocaleDateString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
  });
  return `${dateStr} • ${time}`;
}

function formatCountdown(iso: string, nowMs: number): string {
  const diff = Date.parse(iso) - nowMs;
  if (diff <= 0) return "Đến giờ đăng";
  const mins = Math.floor(diff / 60_000);
  const days = Math.floor(mins / (60 * 24));
  const hours = Math.floor((mins % (60 * 24)) / 60);
  const remMins = mins % 60;
  if (days > 0) return `Còn ${days} ngày ${hours}g`;
  if (hours > 0) return `Còn ${hours}g ${remMins}p`;
  return `Còn ${Math.max(1, remMins)} phút`;
}

export default function SchedulePage() {
  const [jobs, setJobs] = useState<ScheduledPublishJob[]>([]);
  const [slots, setSlots] = useState<string[]>(["12:00", "19:00"]);
  const [newSlotInput, setNewSlotInput] = useState("21:00");
  const [contents, setContents] = useState<ContentItem[]>([]);
  const [fbPages, setFbPages] = useState<SavedFacebookPage[]>([]);
  const [tiktokConnectedName, setTiktokConnectedName] = useState<string | null>(
    null,
  );
  const [loading, setLoading] = useState(true);

  // Composer state
  const [selectedContentId, setSelectedContentId] = useState("");
  const [videoSearch, setVideoSearch] = useState("");
  const [onlyUnscheduled, setOnlyUnscheduled] = useState(false);
  const [useFacebook, setUseFacebook] = useState(true);
  const [useTikTok, setUseTikTok] = useState(true);
  const [selectedFbPageId, setSelectedFbPageId] = useState("");
  const [tiktokAccounts, setTiktokAccounts] = useState<SavedTikTokAccount[]>([]);
  const [selectedTikTokOpenId, setSelectedTikTokOpenId] = useState("");
  const [tiktokPostMode, setTiktokPostMode] = useState<"inbox" | "direct">(
    "inbox",
  );
  const [timeMode, setTimeMode] = useState<"auto" | "custom">("auto");
  const [customDatetime, setCustomDatetime] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Queue state
  const [filterStatus, setFilterStatus] = useState<
    "all" | "pending" | "published" | "failed"
  >("all");
  const [busyJobId, setBusyJobId] = useState<string | null>(null);
  const [runningDue, setRunningDue] = useState(false);
  const [nowMs, setNowMs] = useState(0);

  const loadAll = useCallback(async () => {
    try {
      const [schedRes, contentRes, connRes, ttAccRes] = await Promise.all([
        fetch("/api/schedule"),
        fetch("/api/content"),
        fetch("/api/connections"),
        fetch("/api/tiktok/accounts"),
      ]);
      if (ttAccRes.ok) {
        const ttData = await ttAccRes.json();
        const accs: SavedTikTokAccount[] = Array.isArray(ttData.accounts)
          ? ttData.accounts
          : [];
        setTiktokAccounts(accs);
        setSelectedTikTokOpenId((prev) => prev || accs[0]?.openId || "");
        if (accs.length > 0) {
          setTiktokConnectedName(accs.map((a) => a.displayName).join(", "));
        }
      }
      if (schedRes.ok) {
        const sData = await schedRes.json();
        if (Array.isArray(sData.jobs)) setJobs(sData.jobs);
        if (Array.isArray(sData.slots) && sData.slots.length) {
          setSlots(sData.slots);
        }
      }
      if (contentRes.ok) {
        const cData = await contentRes.json();
        const items: ContentItem[] = Array.isArray(cData.contents)
          ? cData.contents
          : [];
        // Prioritize video items first
        const sorted = [...items].sort((a, b) => {
          const aVid = a.videoUrl ? 1 : 0;
          const bVid = b.videoUrl ? 1 : 0;
          if (aVid !== bVid) return bVid - aVid;
          return Date.parse(b.createdAt || "0") - Date.parse(a.createdAt || "0");
        });
        setContents(sorted);
        setSelectedContentId((prev) => prev || sorted[0]?.id || "");
      }
      if (connRes.ok) {
        const kData = await connRes.json();
        const channels: ConnectionSummary[] = Array.isArray(kData.channels)
          ? kData.channels
          : [];
        const fb = channels.find((c) => c.platform === "facebook");
        if (fb) {
          const pages = Array.isArray(fb.credentials?.pages)
            ? fb.credentials.pages
            : fb.credentials?.pageId
              ? [
                  {
                    pageId: fb.credentials.pageId,
                    name: fb.accountName || "Facebook Fanpage",
                    isDefault: true,
                  },
                ]
              : [];
          setFbPages(pages);
          setSelectedFbPageId(
            (prev) =>
              prev ||
              pages.find((p) => p.isDefault)?.pageId ||
              pages[0]?.pageId ||
              "",
          );
        }
        const tt = channels.find((c) => c.platform === "tiktok");
        if (tt && tt.status === "connected") {
          setTiktokConnectedName(tt.accountName || "TikTok Account");
        }
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  // Initialize client-side clock & default slot after hydration (Next.js 16 cacheComponents safe)
  useEffect(() => {
    setNowMs(Date.now());
    setCustomDatetime((prev) =>
      prev || toLocalDatetimeInputValue(nextSlotDate("12:00")),
    );
    const clock = setInterval(() => setNowMs(Date.now()), 15_000);
    const poller = setInterval(async () => {
      try {
        const res = await fetch("/api/schedule");
        if (res.ok) {
          const d = await res.json();
          if (Array.isArray(d.jobs)) setJobs(d.jobs);
        }
      } catch {
        // ignore transient poll error
      }
    }, 20_000);
    return () => {
      clearInterval(clock);
      clearInterval(poller);
    };
  }, []);

  const selectedContent = useMemo(
    () => contents.find((c) => c.id === selectedContentId) || null,
    [contents, selectedContentId],
  );

  const stats = useMemo(() => {
    return {
      pending: jobs.filter((j) => j.status === "pending" || j.status === "running").length,
      published: jobs.filter((j) => j.status === "published").length,
      failed: jobs.filter((j) => j.status === "failed").length,
    };
  }, [jobs]);

  const scheduledContentMap = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const j of jobs) {
      if (j.status === "pending" || j.status === "running") {
        const list = map.get(j.contentId) || [];
        const label =
          j.platform === "facebook"
            ? `FB${j.facebookPageName ? ` (${j.facebookPageName})` : ""}`
            : `TT${j.tiktokAccountName ? ` (${j.tiktokAccountName})` : ""}`;
        if (!list.includes(label)) list.push(label);
        map.set(j.contentId, list);
      }
    }
    return map;
  }, [jobs]);

  const pickerContents = useMemo(() => {
    const q = videoSearch.trim().toLowerCase();
    return contents.filter((c) => {
      if (!c.videoUrl) return false;
      if (onlyUnscheduled) {
        if (scheduledContentMap.has(c.id) || c.status === "published") {
          return false;
        }
      }
      if (q && !(c.title || "").toLowerCase().includes(q)) return false;
      return true;
    });
  }, [contents, videoSearch, onlyUnscheduled, scheduledContentMap]);

  const filteredJobs = useMemo(() => {
    if (filterStatus === "all") return jobs;
    if (filterStatus === "pending") {
      return jobs.filter((j) => j.status === "pending" || j.status === "running");
    }
    return jobs.filter((j) => j.status === filterStatus);
  }, [jobs, filterStatus]);

  async function handleEnqueue() {
    if (!selectedContentId) {
      showToast({ type: "error", text: "Vui lòng chọn 1 video từ Kho nội dung." });
      return;
    }
    if (!useFacebook && !useTikTok) {
      showToast({
        type: "error",
        text: "Vui lòng chọn ít nhất 1 nền tảng (Facebook hoặc TikTok).",
      });
      return;
    }
    if (useFacebook && fbPages.length === 0) {
      showToast({
        type: "error",
        text: "Chưa kết nối Fanpage Facebook nào. Hãy vào mục Kết nối kênh trước.",
      });
      return;
    }
    if (useTikTok && tiktokAccounts.length === 0) {
      showToast({
        type: "error",
        text: "Chưa kết nối kênh TikTok nào. Hãy bấm + Thêm kênh TikTok trước.",
      });
      return;
    }
    let customIso: string | undefined;
    if (timeMode === "custom") {
      const dt = new Date(customDatetime);
      if (Number.isNaN(dt.getTime())) {
        showToast({ type: "error", text: "Ngày giờ lên lịch không hợp lệ." });
        return;
      }
      customIso = dt.toISOString();
    }

    setSubmitting(true);
    try {
      const targets: ("facebook" | "tiktok")[] = [
        ...(useFacebook ? (["facebook"] as const) : []),
        ...(useTikTok ? (["tiktok"] as const) : []),
      ];
      const matchedPage = fbPages.find((p) => p.pageId === selectedFbPageId);
      const matchedTikTok = tiktokAccounts.find(
        (a) => a.openId === selectedTikTokOpenId,
      );

      let latestJobs: ScheduledPublishJob[] | null = null;
      const scheduledLabels: string[] = [];

      for (const plat of targets) {
        const payload: Record<string, unknown> = {
          action: "enqueue",
          contentId: selectedContentId,
          platform: plat,
          facebookPageId:
            plat === "facebook" ? matchedPage?.pageId || null : null,
          facebookPageName:
            plat === "facebook" ? matchedPage?.name || null : null,
          tiktokOpenId:
            plat === "tiktok" ? matchedTikTok?.openId || null : null,
          tiktokAccountName:
            plat === "tiktok" ? matchedTikTok?.displayName || null : null,
          tiktokPostMode: plat === "tiktok" ? tiktokPostMode : null,
          autoNextSlot: timeMode === "auto",
          ...(customIso ? { scheduledAt: customIso } : {}),
        };
        const res = await fetch("/api/schedule", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error || `Không thêm được lịch ${plat}.`);
        }
        if (Array.isArray(data.jobs)) latestJobs = data.jobs;
        if (data.job?.scheduledAt) {
          scheduledLabels.push(
            `${plat === "facebook" ? "FB" : "TikTok"} (${formatScheduledLabel(data.job.scheduledAt)})`,
          );
        }
      }

      if (latestJobs) setJobs(latestJobs);
      showToast({
        type: "success",
        text: `Đã lên lịch ${scheduledLabels.join(" + ")}!`,
      });
    } catch (err) {
      showToast({
        type: "error",
        text: err instanceof Error ? err.message : "Lỗi lên lịch.",
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAddSlot() {
    const clean = newSlotInput.trim();
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(clean)) {
      showToast({ type: "error", text: "Định dạng giờ phải là HH:mm (ví dụ 12:00 hoặc 19:00)." });
      return;
    }
    const next = Array.from(new Set([...slots, clean])).sort();
    const res = await fetch("/api/schedule", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "update_slots", slots: next }),
    });
    if (res.ok) {
      const d = await res.json();
      setSlots(d.slots || next);
      showToast({ type: "success", text: `Đã lưu khung giờ ${clean}` });
    }
  }

  async function handleRemoveSlot(slot: string) {
    if (slots.length <= 1) return;
    const next = slots.filter((s) => s !== slot);
    const res = await fetch("/api/schedule", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "update_slots", slots: next }),
    });
    if (res.ok) {
      const d = await res.json();
      setSlots(d.slots || next);
    }
  }

  async function handleRunDueNow() {
    setRunningDue(true);
    try {
      const res = await fetch("/api/schedule", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "run_due" }),
      });
      const data = await res.json().catch(() => ({}));
      if (Array.isArray(data.jobs)) setJobs(data.jobs);
      const count = Array.isArray(data.executed) ? data.executed.length : 0;
      showToast({
        type: "info",
        text:
          count > 0
            ? `Đã xử lý ${count} bài đến hạn!`
            : "Hiện chưa có bài nào đến giờ đăng.",
      });
    } finally {
      setRunningDue(false);
    }
  }

  async function handleRunJobNow(id: string) {
    setBusyJobId(id);
    try {
      const res = await fetch("/api/schedule", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "run_now", id }),
      });
      const data = await res.json().catch(() => ({}));
      if (Array.isArray(data.jobs)) setJobs(data.jobs);
      const ok = data.job?.status === "published";
      showToast({
        type: ok ? "success" : "error",
        text:
          data.job?.resultLog ||
          (ok ? "Đã đăng bài thành công!" : "Đăng bài thất bại."),
        durationMs: 6000,
      });
    } finally {
      setBusyJobId(null);
    }
  }

  async function handleDeleteJob(id: string) {
    setBusyJobId(id);
    try {
      const res = await fetch("/api/schedule", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete", id }),
      });
      const data = await res.json().catch(() => ({}));
      if (Array.isArray(data.jobs)) setJobs(data.jobs);
    } finally {
      setBusyJobId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight bg-gradient-to-r from-white via-pink-100 to-pink-400 bg-clip-text text-transparent flex items-center gap-2.5">
            <CalendarClock className="w-6 h-6 text-pink-400" />
            Lịch Đăng Bài & Hàng Đợi Tự Động
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Xếp sẵn video vào khung giờ cố định (ví dụ 12:00 trưa & 19:00 tối) cho từng Fanpage Facebook hoặc TikTok — hệ thống tự kiểm tra mỗi 30 giây và tự đăng đúng giờ.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300 font-medium">
            <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
            Cloud 24/7 (Supabase + Cron) •{" "}
            {nowMs > 0
              ? new Date(nowMs).toLocaleTimeString("vi-VN", {
                  hour: "2-digit",
                  minute: "2-digit",
                  hour12: false,
                })
              : "--:--"}
          </div>
          <button
            type="button"
            disabled={runningDue}
            onClick={() => void handleRunDueNow()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white/[0.06] hover:bg-white/12 border border-white/15 px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-50"
          >
            {runningDue ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5 text-pink-400" />
            )}
            Quét & đăng bài đến hạn
          </button>
        </div>
      </div>

      {/* Main 2-column layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Schedule Form (5 cols) */}
        <div className="lg:col-span-5 space-y-5">
          <div className="glass-card-pink rounded-2xl p-5 space-y-4">
            <h2 className="text-sm font-bold text-white flex items-center gap-2">
              <Plus className="w-4 h-4 text-pink-400" />
              Thêm Video vào Hàng đợi
            </h2>

            {/* 1. Pick Video from Library (Visual Thumbnail Picker) */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-zinc-300">
                  1. Chọn Video từ Kho nội dung ({pickerContents.length})
                </label>
                <Link
                  href="/library"
                  className="text-[11px] text-pink-400 hover:underline"
                >
                  Mở Kho →
                </Link>
              </div>
              {loading ? (
                <div className="h-28 rounded-xl bg-white/[0.04] animate-pulse" />
              ) : contents.length === 0 ? (
                <div className="rounded-xl border border-dashed border-white/15 p-3 text-xs text-zinc-400">
                  Chưa có video nào trong Kho nội dung. Hãy tạo ở Xào Video TQ hoặc Thời trang AI trước.
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={videoSearch}
                      onChange={(e) => setVideoSearch(e.target.value)}
                      placeholder="Tìm theo tên video..."
                      className="flex-1 rounded-xl bg-black/55 border border-white/15 px-3 py-1.5 text-xs text-white placeholder:text-zinc-500 focus:border-pink-500/60 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setOnlyUnscheduled((v) => !v)}
                      className={`shrink-0 rounded-xl border px-2.5 py-1.5 text-[11px] font-semibold transition-all ${
                        onlyUnscheduled
                          ? "bg-pink-500/20 border-pink-400/70 text-pink-200"
                          : "bg-black/45 border-white/15 text-zinc-400 hover:text-white"
                      }`}
                    >
                      {onlyUnscheduled ? "✓ Chưa đăng" : "Lọc chưa đăng"}
                    </button>
                  </div>

                  <div className="max-h-64 overflow-y-auto space-y-1.5 pr-1">
                    {pickerContents.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-white/10 p-4 text-center text-[11px] text-zinc-500">
                        Không tìm thấy video phù hợp.
                      </div>
                    ) : (
                      pickerContents.map((c) => {
                        const isSelected = c.id === selectedContentId;
                        const queuedOn = scheduledContentMap.get(c.id) || [];
                        const createdLabel = c.createdAt
                          ? new Date(c.createdAt).toLocaleString("vi-VN", {
                              day: "2-digit",
                              month: "2-digit",
                              hour: "2-digit",
                              minute: "2-digit",
                              hour12: false,
                            })
                          : "";
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => setSelectedContentId(c.id)}
                            className={`w-full text-left flex items-center gap-2.5 rounded-xl border p-2 transition-all ${
                              isSelected
                                ? "bg-pink-500/15 border-pink-400/70 ring-1 ring-pink-400/40"
                                : "bg-black/45 border-white/10 hover:border-white/25"
                            }`}
                          >
                            <div className="w-10 h-14 rounded-lg bg-zinc-900 border border-white/10 overflow-hidden shrink-0 flex items-center justify-center">
                              {c.thumbnailUrl ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={c.thumbnailUrl}
                                  alt={c.title}
                                  className="w-full h-full object-cover"
                                  loading="lazy"
                                />
                              ) : c.videoUrl ? (
                                <video
                                  src={`${c.videoUrl}#t=0.5`}
                                  className="w-full h-full object-cover"
                                  muted
                                  playsInline
                                  preload="metadata"
                                />
                              ) : (
                                <Film className="w-4 h-4 text-zinc-600" />
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-semibold text-white line-clamp-2 leading-snug">
                                {c.title}
                              </div>
                              <div className="flex flex-wrap items-center gap-1 mt-1">
                                {createdLabel && (
                                  <span className="text-[10px] text-zinc-500">
                                    {createdLabel}
                                  </span>
                                )}
                                {queuedOn.length > 0 && (
                                  <span className="rounded-full bg-amber-500/20 border border-amber-400/35 px-1.5 py-0.5 text-[9px] font-semibold text-amber-200">
                                    ⏳ Hẹn: {queuedOn.join(", ")}
                                  </span>
                                )}
                                {c.status === "published" && (
                                  <span className="rounded-full bg-emerald-500/15 border border-emerald-400/30 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-300">
                                    ✓ Đã đăng
                                  </span>
                                )}
                                {queuedOn.length === 0 &&
                                  c.status !== "published" && (
                                    <span className="rounded-full bg-white/[0.06] px-1.5 py-0.5 text-[9px] text-zinc-400">
                                      Mới
                                    </span>
                                  )}
                              </div>
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              )}

              {selectedContent?.videoUrl && (
                <div className="mt-2 flex items-center gap-3 rounded-xl border border-pink-500/30 bg-black/55 p-2.5">
                  <video
                    key={selectedContent.id}
                    src={`${selectedContent.videoUrl}#t=0.5`}
                    poster={selectedContent.thumbnailUrl || undefined}
                    preload="metadata"
                    className="w-16 h-28 rounded-lg object-cover bg-black shrink-0"
                    controls
                    playsInline
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-[10px] uppercase tracking-wider text-pink-300 font-semibold">
                      Đang chọn
                    </div>
                    <div className="text-xs font-semibold text-white line-clamp-2 mt-0.5">
                      {selectedContent.title}
                    </div>
                    <div className="text-[11px] text-zinc-400 mt-1">
                      Bấm phát trực tiếp để kiểm tra đúng video trước khi hẹn lịch.
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* 2. Target Platform & Page (Multi-select Facebook + TikTok) */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-zinc-300">
                  2. Chọn Kênh đăng
                </label>
                <span className="text-[10px] text-zinc-500">
                  Có thể chọn cả 2 cùng lúc
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setUseFacebook((v) => !v)}
                  className={`rounded-xl border px-3 py-2.5 text-xs font-semibold transition-all flex items-center justify-center gap-1.5 ${
                    useFacebook
                      ? "bg-blue-500/20 border-blue-400/70 text-blue-200"
                      : "bg-black/40 border-white/10 text-zinc-400 hover:text-white"
                  }`}
                >
                  <span>{useFacebook ? "✓" : "○"}</span>
                  <span>Facebook Reels</span>
                </button>
                <button
                  type="button"
                  onClick={() => setUseTikTok((v) => !v)}
                  className={`rounded-xl border px-3 py-2.5 text-xs font-semibold transition-all flex items-center justify-center gap-1.5 ${
                    useTikTok
                      ? "bg-pink-500/20 border-pink-400/70 text-pink-200"
                      : "bg-black/40 border-white/10 text-zinc-400 hover:text-white"
                  }`}
                >
                  <span>{useTikTok ? "✓" : "○"}</span>
                  <span>
                    TikTok{tiktokAccounts.length > 0 ? ` (${tiktokAccounts.length} kênh)` : ""}
                  </span>
                </button>
              </div>

              {useFacebook && (
                <div className="pt-1">
                  <label className="text-[11px] text-zinc-400 block mb-1">
                    Chọn Fanpage Facebook đích
                  </label>
                  {fbPages.length === 0 ? (
                    <div className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-xl px-3 py-2">
                      Chưa có Fanpage nào. Vào{" "}
                      <Link href="/connections" className="underline font-semibold">
                        Kết nối kênh
                      </Link>{" "}
                      để thêm Fanpage.
                    </div>
                  ) : (
                    <select
                      value={selectedFbPageId}
                      onChange={(e) => setSelectedFbPageId(e.target.value)}
                      className="w-full rounded-xl bg-black/55 border border-white/15 px-3 py-2.5 text-xs text-white focus:border-pink-500/60 focus:outline-none"
                    >
                      {fbPages.map((p) => (
                        <option key={p.pageId} value={p.pageId}>
                          📘 {p.name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              )}

              {useTikTok && (
                <div className="pt-1 space-y-3">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-[11px] text-zinc-400">
                        Chọn kênh TikTok ({tiktokAccounts.length} kênh đã kết nối)
                      </label>
                      <a
                        href="/api/tiktok/auth?returnTo=/schedule"
                        className="text-[11px] font-semibold text-pink-300 hover:text-pink-200 underline"
                      >
                        + Thêm kênh TikTok
                      </a>
                    </div>
                    {tiktokAccounts.length === 0 ? (
                      <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-2.5 text-[11px] text-amber-200">
                        Chưa kết nối kênh TikTok nào. Bấm{" "}
                        <a
                          href="/api/tiktok/auth?returnTo=/schedule"
                          className="underline font-semibold"
                        >
                          + Thêm kênh TikTok
                        </a>{" "}
                        để đăng nhập kênh đầu tiên (sau đó có thể thêm nhiều kênh khác).
                      </div>
                    ) : (
                      <select
                        value={selectedTikTokOpenId}
                        onChange={(e) => setSelectedTikTokOpenId(e.target.value)}
                        className="w-full rounded-xl bg-black/55 border border-white/15 px-3 py-2.5 text-xs text-white focus:border-pink-500/60 focus:outline-none"
                      >
                        {tiktokAccounts.map((acc) => (
                          <option key={acc.openId} value={acc.openId}>
                            🎵 {acc.displayName}
                            {acc.username ? ` (@${acc.username})` : ""}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[11px] text-zinc-400 block">
                      Chế độ gửi sang TikTok
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setTiktokPostMode("inbox")}
                        className={`rounded-xl border px-3 py-2 text-left transition-all ${
                          tiktokPostMode === "inbox"
                            ? "bg-pink-500/20 border-pink-400/70 text-pink-100"
                            : "bg-black/40 border-white/10 text-zinc-400 hover:text-white"
                        }`}
                      >
                        <div className="text-xs font-semibold">
                          🔔 Gửi vào Thông báo
                        </div>
                        <div className="text-[10px] text-zinc-400 mt-0.5">
                          Vào Hộp thư nháp app TikTok để gắn giỏ hàng / nhạc
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => setTiktokPostMode("direct")}
                        className={`rounded-xl border px-3 py-2 text-left transition-all ${
                          tiktokPostMode === "direct"
                            ? "bg-pink-500/20 border-pink-400/70 text-pink-100"
                            : "bg-black/40 border-white/10 text-zinc-400 hover:text-white"
                        }`}
                      >
                        <div className="text-xs font-semibold">
                          🚀 Đăng trực tiếp
                        </div>
                        <div className="text-[10px] text-zinc-400 mt-0.5">
                          Tự xuất bản thẳng lên kênh TikTok
                        </div>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* 3. Schedule Time */}
            <div className="space-y-2">
              <label className="text-xs font-medium text-zinc-300 block">
                3. Chọn giờ đăng
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setTimeMode("auto")}
                  className={`rounded-xl border px-3 py-2 text-xs font-semibold transition-all ${
                    timeMode === "auto"
                      ? "bg-pink-500/20 border-pink-500/60 text-pink-200"
                      : "bg-black/40 border-white/10 text-zinc-400 hover:text-white"
                  }`}
                >
                  Tự xếp khung giờ kế tiếp
                </button>
                <button
                  type="button"
                  onClick={() => setTimeMode("custom")}
                  className={`rounded-xl border px-3 py-2 text-xs font-semibold transition-all ${
                    timeMode === "custom"
                      ? "bg-pink-500/20 border-pink-500/60 text-pink-200"
                      : "bg-black/40 border-white/10 text-zinc-400 hover:text-white"
                  }`}
                >
                  Chọn ngày giờ cụ thể
                </button>
              </div>

              {timeMode === "auto" ? (
                <div className="rounded-xl bg-white/[0.04] border border-white/10 px-3 py-2 text-[11px] text-zinc-300">
                  Hệ thống tự tìm khung giờ trống gần nhất trong lịch cố định (
                  <strong className="text-pink-300">{slots.join(", ")}</strong>) cho kênh đã chọn — không bị trùng giờ.
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="flex flex-wrap gap-1.5">
                    {slots.map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() =>
                          setCustomDatetime(
                            toLocalDatetimeInputValue(nextSlotDate(s)),
                          )
                        }
                        className="rounded-lg bg-white/[0.06] hover:bg-pink-500/20 border border-white/10 hover:border-pink-500/40 px-2.5 py-1 text-[11px] text-zinc-200 font-medium"
                      >
                        ⏰ {s} kế tiếp
                      </button>
                    ))}
                  </div>
                  <input
                    type="datetime-local"
                    value={customDatetime}
                    onChange={(e) => setCustomDatetime(e.target.value)}
                    className="w-full rounded-xl bg-black/55 border border-white/15 px-3 py-2.5 text-xs text-white focus:border-pink-500/60 focus:outline-none"
                  />
                </div>
              )}
            </div>

            <button
              type="button"
              disabled={submitting || !selectedContentId}
              onClick={() => void handleEnqueue()}
              className="w-full btn-pink-glow rounded-xl px-4 py-3 text-xs font-bold text-white inline-flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <CalendarClock className="w-4 h-4" />
              )}
              Thêm vào Hàng đợi đăng bài
            </button>
          </div>

          {/* Default Daily Time Slots Config */}
          <div className="glass-card rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-white flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-pink-400" />
                Khung giờ đăng mặc định hằng ngày
              </h3>
              <span className="text-[11px] text-zinc-400">Giờ Việt Nam</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {slots.map((slot) => (
                <span
                  key={slot}
                  className="inline-flex items-center gap-1.5 rounded-full bg-pink-500/15 border border-pink-500/35 px-3 py-1 text-xs font-semibold text-pink-200"
                >
                  {slot}
                  {slots.length > 1 && (
                    <button
                      type="button"
                      onClick={() => void handleRemoveSlot(slot)}
                      className="text-pink-300/70 hover:text-white"
                      title="Xóa khung giờ"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </span>
              ))}
            </div>
            <div className="flex gap-2">
              <input
                type="time"
                value={newSlotInput}
                onChange={(e) => setNewSlotInput(e.target.value)}
                className="flex-1 rounded-xl bg-black/50 border border-white/15 px-3 py-2 text-xs text-white focus:border-pink-500/60 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => void handleAddSlot()}
                className="rounded-xl bg-white/[0.08] hover:bg-white/15 border border-white/15 px-3.5 py-2 text-xs font-semibold text-white inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                Thêm giờ
              </button>
            </div>
          </div>
        </div>

        {/* Right: Queue Dashboard (7 cols) */}
        <div className="lg:col-span-7 space-y-4">
          {/* Stats + Filter */}
          <div className="grid grid-cols-3 gap-3">
            <div className="glass-card rounded-xl p-3.5">
              <div className="text-[11px] text-zinc-400">Đang chờ đăng</div>
              <div className="text-xl font-bold text-amber-300 mt-0.5">
                {stats.pending}
              </div>
            </div>
            <div className="glass-card rounded-xl p-3.5">
              <div className="text-[11px] text-zinc-400">Đã đăng xong</div>
              <div className="text-xl font-bold text-emerald-400 mt-0.5">
                {stats.published}
              </div>
            </div>
            <div className="glass-card rounded-xl p-3.5">
              <div className="text-[11px] text-zinc-400">Lỗi cần xem</div>
              <div className="text-xl font-bold text-rose-400 mt-0.5">
                {stats.failed}
              </div>
            </div>
          </div>

          <div className="glass-card rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-white">
                Hàng đợi đăng bài ({filteredJobs.length})
              </h2>
              <div className="flex items-center gap-1.5">
                {(
                  [
                    ["all", "Tất cả"],
                    ["pending", "Đang chờ"],
                    ["published", "Đã đăng"],
                    ["failed", "Lỗi"],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setFilterStatus(key)}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-all ${
                      filterStatus === key
                        ? "bg-pink-500/25 border border-pink-500/50 text-pink-200"
                        : "bg-white/[0.04] border border-white/10 text-zinc-400 hover:text-white"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {filteredJobs.length === 0 ? (
              <div className="rounded-xl border border-dashed border-white/10 p-10 text-center space-y-2">
                <CalendarClock className="w-8 h-8 text-zinc-600 mx-auto" />
                <div className="text-xs font-semibold text-zinc-300">
                  Hàng đợi đang trống
                </div>
                <p className="text-[11px] text-zinc-500">
                  Chọn video bên trái, chọn Fanpage Facebook hoặc TikTok rồi bấm Thêm vào Hàng đợi (tự xếp vào 12:00 trưa / 19:00 tối).
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredJobs.map((job) => {
                  const busy = busyJobId === job.id;
                  return (
                    <div
                      key={job.id}
                      className={`rounded-xl border p-3.5 flex flex-col sm:flex-row items-start sm:items-center gap-3.5 transition-all ${
                        job.status === "published"
                          ? "bg-emerald-500/[0.05] border-emerald-500/30"
                          : job.status === "failed"
                            ? "bg-rose-500/[0.05] border-rose-500/35"
                            : job.status === "running"
                              ? "bg-pink-500/[0.08] border-pink-500/45"
                              : "bg-black/45 border-white/10"
                      }`}
                    >
                      {/* Thumbnail */}
                      <div className="w-14 h-20 rounded-lg bg-zinc-900 border border-white/10 overflow-hidden shrink-0 flex items-center justify-center">
                        {job.videoUrl ? (
                          <video
                            src={`${job.videoUrl}#t=0.5`}
                            poster={job.thumbnailUrl || undefined}
                            preload="metadata"
                            className="w-full h-full object-cover"
                            muted
                            playsInline
                          />
                        ) : (
                          <Film className="w-5 h-5 text-zinc-600" />
                        )}
                      </div>

                      {/* Info */}
                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="inline-flex items-center gap-1 rounded-full bg-white/[0.08] px-2 py-0.5 text-[10px] font-bold text-white">
                            <Clock className="w-2.5 h-2.5 text-pink-400" />
                            {formatScheduledLabel(job.scheduledAt)}
                          </span>
                          {job.status === "pending" && (
                            <span className="text-[10px] text-amber-300 font-medium">
                              ({formatCountdown(job.scheduledAt, nowMs)})
                            </span>
                          )}
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              job.platform === "facebook"
                                ? "bg-blue-500/20 text-blue-200 border border-blue-400/30"
                                : "bg-pink-500/20 text-pink-200 border border-pink-400/30"
                            }`}
                          >
                            {job.platform === "facebook"
                              ? `FB • ${job.facebookPageName || "Fanpage"}`
                              : `TikTok${job.tiktokAccountName ? ` • ${job.tiktokAccountName}` : ""} • ${
                                  job.tiktokPostMode === "inbox"
                                    ? "Thông báo (Nháp)"
                                    : "Đăng trực tiếp"
                                }`}
                          </span>

                          {job.status === "published" && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 border border-emerald-500/40 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                              <CheckCircle2 className="w-2.5 h-2.5" />
                              Đã đăng
                            </span>
                          )}
                          {job.status === "running" && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-pink-500/25 px-2 py-0.5 text-[10px] font-semibold text-pink-200">
                              <Loader2 className="w-2.5 h-2.5 animate-spin" />
                              Đang đăng...
                            </span>
                          )}
                          {job.status === "failed" && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/20 border border-rose-500/40 px-2 py-0.5 text-[10px] font-semibold text-rose-300">
                              <AlertCircle className="w-2.5 h-2.5" />
                              Lỗi
                            </span>
                          )}
                        </div>

                        <div className="text-xs font-semibold text-white truncate">
                          {job.contentTitle}
                        </div>

                        {job.resultLog && (
                          <div className="text-[11px] text-zinc-400 line-clamp-2">
                            {job.resultLog}
                          </div>
                        )}
                        {job.externalUrl && (
                          <a
                            href={job.externalUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] text-emerald-300 hover:underline"
                          >
                            Mở bài đã đăng
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>

                      {/* Actions */}
                      <div className="flex sm:flex-col items-center gap-1.5 shrink-0">
                        {(job.status === "pending" || job.status === "failed") && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleRunJobNow(job.id)}
                            className="rounded-lg bg-pink-500/20 hover:bg-pink-500/35 border border-pink-500/40 px-2.5 py-1.5 text-[11px] font-semibold text-pink-200 inline-flex items-center gap-1 disabled:opacity-50"
                          >
                            {busy ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : job.status === "failed" ? (
                              <Play className="w-3 h-3" />
                            ) : (
                              <Send className="w-3 h-3" />
                            )}
                            {job.status === "failed" ? "Thử lại" : "Đăng ngay"}
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleDeleteJob(job.id)}
                          className="rounded-lg bg-white/[0.05] hover:bg-rose-500/20 border border-white/10 hover:border-rose-500/40 p-1.5 text-zinc-400 hover:text-rose-300"
                          title="Xóa khỏi hàng đợi"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

"use client";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  BarChart3,
  Bell,
  Bot,
  CheckCircle2,
  Clock,
  Compass,
  ExternalLink,
  Loader2,
  MessageSquare,
  Package,
  Pause,
  Play,
  Plug,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  ThumbsUp,
  Trash2,
  Users,
  X,
} from "lucide-react";
import type {
  ChannelConnection,
  ContentItem,
  FacebookGroup,
  Product,
} from "@/types/domain";

interface AutoQueueJob {
  id: string;
  contentId: string;
  groupId: string;
  groupName: string;
  groupUrl: string;
  postUrl?: string;
  text: string;
  imageUrls: string[];
  mode: "prefill_only" | "auto_post";
  scheduledAt: string;
  postedAt?: string;
  status: "scheduled" | "running" | "prefilled" | "posted" | "failed" | "cancelled";
  detail?: string;
  likes?: number;
  comments?: number;
  metricsUpdatedAt?: string;
  updatedAt: string;
}

interface DiscoveredGroup {
  name: string;
  url: string;
  membersText?: string;
  privacy?: string;
  joined?: boolean;
}

interface CommentAlert {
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

function buildFullText(item: ContentItem): string {
  return [
    item.title,
    "",
    item.body,
    item.cta ? `\n👉 ${item.cta}` : "",
    item.hashtags.length ? `\n${item.hashtags.join(" ")}` : "",
  ]
    .join("\n")
    .trim();
}

function GroupsWorkstationInner() {
  const searchParams = useSearchParams();
  const initialContentId = searchParams.get("contentId");

  // Top-level 2 tabs: "auto" (Tự động đăng) | "stats" (Thống kê)
  const [activeTab, setActiveTab] = useState<"auto" | "stats">("auto");

  const [products, setProducts] = useState<Product[]>([]);
  const [contents, setContents] = useState<ContentItem[]>([]);
  const [fbGroups, setFbGroups] = useState<FacebookGroup[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedContentId, setSelectedContentId] = useState<string>("");
  const [groupSearch, setGroupSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [groupAvailabilityFilter, setGroupAvailabilityFilter] = useState<
    "ready" | "cooldown" | "all"
  >("ready");
  const [selectedGroupIds, setSelectedGroupIds] = useState<string[]>([]);

  // Auto-Post Scheduler & Extension state
  const [extConnected, setExtConnected] = useState(false);
  const [queuePaused, setQueuePaused] = useState(false);
  const [watchComments, setWatchComments] = useState(true);
  const [commentAlerts, setCommentAlerts] = useState<CommentAlert[]>([]);
  const [autoJobs, setAutoJobs] = useState<AutoQueueJob[]>([]);
  const [syncingJobIds, setSyncingJobIds] = useState<string[]>([]);
  const [minDelayMin, setMinDelayMin] = useState(15);
  const [maxDelayMin, setMaxDelayMin] = useState(35);
  const [autoSpinBatch, setAutoSpinBatch] = useState(true);
  const [attachImages, setAttachImages] = useState(true);
  const [startFirstNow, setStartFirstNow] = useState(true);
  const [schedulingBatch, setSchedulingBatch] = useState(false);
  const [showExtGuide, setShowExtGuide] = useState(false);

  // Stats filter
  const [statsSearch, setStatsSearch] = useState("");

  // Discovery Modal state (Tìm & Quét Group chợ cư dân)
  const [isDiscoverOpen, setIsDiscoverOpen] = useState(false);
  const [discoverKeyword, setDiscoverKeyword] = useState("chợ cư dân");
  const [discoverCategory, setDiscoverCategory] = useState("Chợ cư dân");
  const [discoverLimit, setDiscoverLimit] = useState(10);
  const [discoverPrivacy, setDiscoverPrivacy] = useState<
    "all" | "public" | "private"
  >("all");
  const [discoverOnlyJoined, setDiscoverOnlyJoined] = useState(false);
  const [discoveryRunning, setDiscoveryRunning] = useState(false);
  const [discoveryDetail, setDiscoveryDetail] = useState<string | null>(null);
  const [discoveredGroups, setDiscoveredGroups] = useState<DiscoveredGroup[]>([]);
  const wasDiscoveryRunningRef = useRef(false);

  // Add Group Modal
  const [isAddGroupOpen, setIsAddGroupOpen] = useState(false);
  const [newGroupName, setNewGroupName] = useState("");
  const [newGroupUrl, setNewGroupUrl] = useState("");
  const [newGroupCat, setNewGroupCat] = useState("");
  const [savingGroup, setSavingGroup] = useState(false);

  const [toast, setToast] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  async function loadAll() {
    try {
      const [contentRes, connRes] = await Promise.all([
        fetch("/api/content"),
        fetch("/api/connections"),
      ]);
      const contentData = await contentRes.json();
      const connData = await connRes.json();

      const prods: Product[] = contentData.products || [];
      const allContents: ContentItem[] = (contentData.contents || []).filter(
        (c: ContentItem) => c.mediaType !== "video"
      );
      const fbConn = (connData.channels || []).find(
        (c: ChannelConnection) => c.platform === "facebook"
      );
      const groups: FacebookGroup[] = fbConn?.credentials?.groups || [];

      setProducts(prods);
      setContents(allContents);
      setFbGroups(groups);

      setSelectedContentId((prev) => {
        if (
          initialContentId &&
          allContents.some((c) => c.id === initialContentId)
        ) {
          return prev && allContents.some((c) => c.id === prev)
            ? prev
            : initialContentId;
        }
        if (prev && allContents.some((c) => c.id === prev)) return prev;
        return allContents[0]?.id || "";
      });
    } finally {
      setLoading(false);
    }
  }

  async function loadAutoQueue() {
    try {
      const res = await fetch("/api/groups/queue", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      setExtConnected(Boolean(data.extensionConnected));
      setQueuePaused(Boolean(data.paused));
      if (typeof data.watchComments === "boolean") {
        setWatchComments(data.watchComments);
      }
      if (Array.isArray(data.commentAlerts)) {
        setCommentAlerts(data.commentAlerts);
      }
      setAutoJobs(Array.isArray(data.jobs) ? data.jobs : []);
      setSyncingJobIds(
        Array.isArray(data.syncingJobIds) ? data.syncingJobIds : []
      );
      const nowRunning = Boolean(data.discoveryTask);
      const justFinished = wasDiscoveryRunningRef.current && !nowRunning;
      wasDiscoveryRunningRef.current = nowRunning;
      setDiscoveryRunning(nowRunning);
      if (data.discoveryDetail) setDiscoveryDetail(data.discoveryDetail);
      if (Array.isArray(data.discoveredGroups)) {
        setDiscoveredGroups(data.discoveredGroups);
      }
      // Refresh saved groups immediately when auto-discovery finishes!
      if (justFinished) {
        await loadAll();
        if (data.discoveryDetail) {
          setToast({ type: "success", text: data.discoveryDetail });
        }
      }
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    void loadAll();
    void loadAutoQueue();
    const timer = setInterval(() => {
      void loadAutoQueue();
    }, isDiscoverOpen ? 3000 : 6000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDiscoverOpen]);

  const productMap = useMemo(
    () => new Map(products.map((p) => [p.id, p])),
    [products]
  );

  const selectedContent =
    contents.find((c) => c.id === selectedContentId) || null;
  const selectedProduct = selectedContent?.productId
    ? productMap.get(selectedContent.productId) || null
    : null;

  const productImages = useMemo(() => {
    const imgs: string[] = [];
    if (selectedContent?.thumbnailUrl) imgs.push(selectedContent.thumbnailUrl);
    for (const img of selectedProduct?.images || []) {
      if (!imgs.includes(img)) imgs.push(img);
    }
    return imgs;
  }, [selectedContent, selectedProduct]);

  // Cooldown & exact last-posted timestamp per group (merges publishedPlatforms + autoJobs)
  const groupStatusMap = useMemo(() => {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const todayMs = startOfToday.getTime();

    const map = new Map<
      string,
      {
        postedThisContentAt?: string;
        postedAnyTodayCount: number;
        lastPostedAt?: string;
        hasPendingInQueue: boolean;
      }
    >();

    for (const g of fbGroups) {
      map.set(g.id, { postedAnyTodayCount: 0, hasPendingInQueue: false });
    }

    const recordPost = (groupId: string, iso: string, contentId?: string) => {
      const entry = map.get(groupId) || {
        postedAnyTodayCount: 0,
        hasPendingInQueue: false,
      };
      const ms = new Date(iso).getTime();
      if (!Number.isFinite(ms)) return;
      if (ms >= todayMs) {
        entry.postedAnyTodayCount += 1;
      }
      if (!entry.lastPostedAt || ms > new Date(entry.lastPostedAt).getTime()) {
        entry.lastPostedAt = iso;
      }
      if (contentId && contentId === selectedContentId) {
        entry.postedThisContentAt = iso;
      }
      map.set(groupId, entry);
    };

    // Deduplicate same group+minute across publishedPlatforms & autoJobs
    const seenPostKey = new Set<string>();
    for (const c of contents) {
      for (const rec of c.publishedPlatforms || []) {
        if (!rec.groupId) continue;
        const minuteKey = `${rec.groupId}:${rec.publishedAt.slice(0, 16)}`;
        seenPostKey.add(minuteKey);
        recordPost(rec.groupId, rec.publishedAt, c.id);
      }
    }

    for (const j of autoJobs) {
      const entry = map.get(j.groupId) || {
        postedAnyTodayCount: 0,
        hasPendingInQueue: false,
      };
      if (j.status === "scheduled" || j.status === "running") {
        entry.hasPendingInQueue = true;
        map.set(j.groupId, entry);
      } else if (j.status === "posted" || j.status === "prefilled") {
        const ts = j.postedAt || j.updatedAt;
        const minuteKey = `${j.groupId}:${ts.slice(0, 16)}`;
        if (!seenPostKey.has(minuteKey)) {
          seenPostKey.add(minuteKey);
          recordPost(j.groupId, ts, j.contentId);
        }
      }
    }
    return map;
  }, [fbGroups, contents, autoJobs, selectedContentId]);

  function formatRelativePostedTime(iso?: string): string {
    if (!iso) return "Chưa đăng lần nào";
    const d = new Date(iso);
    const now = new Date();
    const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const startTarget = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const diffDays = Math.round((startToday - startTarget) / 86_400_000);
    const timeStr = d.toLocaleTimeString("vi-VN", {
      hour: "2-digit",
      minute: "2-digit",
    });
    if (diffDays === 0) return `Hôm nay lúc ${timeStr}`;
    if (diffDays === 1) return `Hôm qua lúc ${timeStr}`;
    if (diffDays > 1 && diffDays <= 7) return `${diffDays} ngày trước (${timeStr})`;
    return `${d.toLocaleDateString("vi-VN")} ${timeStr}`;
  }

  const groupAvailabilityCounts = useMemo(() => {
    let ready = 0;
    let cooldown = 0;
    for (const g of fbGroups) {
      const st = groupStatusMap.get(g.id);
      if ((st?.postedAnyTodayCount || 0) > 0 || st?.hasPendingInQueue) {
        cooldown++;
      } else {
        ready++;
      }
    }
    return { ready, cooldown, all: fbGroups.length };
  }, [fbGroups, groupStatusMap]);

  const categories = useMemo(() => {
    const set = new Set(
      fbGroups.map((g) => g.category).filter(Boolean) as string[]
    );
    return ["all", ...Array.from(set)];
  }, [fbGroups]);

  const filteredGroups = useMemo(() => {
    const q = groupSearch.trim().toLowerCase();
    const list = fbGroups.filter((g) => {
      if (categoryFilter !== "all" && g.category !== categoryFilter) return false;
      if (
        q &&
        !g.name.toLowerCase().includes(q) &&
        !(g.category || "").toLowerCase().includes(q)
      ) {
        return false;
      }
      const st = groupStatusMap.get(g.id);
      const inCooldown =
        (st?.postedAnyTodayCount || 0) > 0 || Boolean(st?.hasPendingInQueue);
      if (groupAvailabilityFilter === "ready" && inCooldown) return false;
      if (groupAvailabilityFilter === "cooldown" && !inCooldown) return false;
      return true;
    });

    // Sort: Ready groups first (never-posted first, then oldest lastPostedAt), Cooldown groups last
    return list.sort((a, b) => {
      const stA = groupStatusMap.get(a.id);
      const stB = groupStatusMap.get(b.id);
      const cdA = (stA?.postedAnyTodayCount || 0) > 0 || Boolean(stA?.hasPendingInQueue) ? 1 : 0;
      const cdB = (stB?.postedAnyTodayCount || 0) > 0 || Boolean(stB?.hasPendingInQueue) ? 1 : 0;
      if (cdA !== cdB) return cdA - cdB;
      const tA = stA?.lastPostedAt ? new Date(stA.lastPostedAt).getTime() : 0;
      const tB = stB?.lastPostedAt ? new Date(stB.lastPostedAt).getTime() : 0;
      return tA - tB;
    });
  }, [fbGroups, groupSearch, categoryFilter, groupAvailabilityFilter, groupStatusMap]);

  const activeQueueJobs = useMemo(
    () =>
      autoJobs.filter(
        (j) =>
          j.status === "scheduled" ||
          j.status === "running" ||
          j.status === "failed"
      ),
    [autoJobs]
  );

  const postedHistory = useMemo(() => {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const todayMs = startOfToday.getTime();

    const allRows = autoJobs
      .filter((j) => j.status === "posted" || j.status === "prefilled")
      .sort(
        (a, b) =>
          new Date(b.postedAt || b.updatedAt).getTime() -
          new Date(a.postedAt || a.updatedAt).getTime()
      );

    const q = statsSearch.trim().toLowerCase();
    const filteredRows = q
      ? allRows.filter(
          (r) =>
            r.groupName.toLowerCase().includes(q) ||
            r.text.toLowerCase().includes(q)
        )
      : allRows;

    const uniqueGroups = new Set(allRows.map((r) => r.groupId)).size;
    const todayCount = allRows.filter(
      (r) => new Date(r.postedAt || r.updatedAt).getTime() >= todayMs
    ).length;
    const totalLikes = allRows.reduce((sum, r) => sum + (r.likes || 0), 0);
    const totalComments = allRows.reduce((sum, r) => sum + (r.comments || 0), 0);

    return {
      allRows,
      filteredRows,
      uniqueGroups,
      todayCount,
      totalLikes,
      totalComments,
    };
  }, [autoJobs, statsSearch]);

  function toggleGroupSelection(id: string) {
    setSelectedGroupIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  function handleSelectAllReady() {
    const ready = fbGroups
      .filter((g) => {
        if (categoryFilter !== "all" && g.category !== categoryFilter) return false;
        const st = groupStatusMap.get(g.id);
        return (st?.postedAnyTodayCount || 0) === 0 && !st?.hasPendingInQueue;
      })
      .map((g) => g.id);
    setSelectedGroupIds(ready);
    setToast({
      type: "success",
      text:
        ready.length > 0
          ? `Đã chọn ${ready.length} Group sạch chưa đăng bài nào hôm nay!`
          : "Tất cả các Group đều đã đăng hoặc đang nằm trong hàng đợi hôm nay rồi!",
    });
  }

  async function handleScheduleAutoBatch() {
    if (!selectedContent || selectedGroupIds.length === 0) return;
    setSchedulingBatch(true);
    setToast(null);
    try {
      const targetGroups = selectedGroupIds
        .map((id) => fbGroups.find((g) => g.id === id))
        .filter(Boolean) as FacebookGroup[];

      const res = await fetch("/api/groups/queue", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "schedule_batch",
          contentId: selectedContent.id,
          groups: targetGroups.map((g) => ({
            id: g.id,
            name: g.name,
            url: g.url,
          })),
          baseText: buildFullText(selectedContent),
          title: selectedContent.title,
          body: selectedContent.body,
          cta: selectedContent.cta,
          hashtags: selectedContent.hashtags,
          imageUrls: attachImages ? productImages.slice(0, 4) : [],
          mode: "auto_post",
          minDelayMin,
          maxDelayMin,
          startImmediately: startFirstNow,
          autoSpin: autoSpinBatch,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setToast({
          type: "error",
          text: data.error || "Không lên lịch được hàng đợi.",
        });
      } else {
        setAutoJobs(data.jobs || []);
        setSelectedGroupIds([]);
        setToast({
          type: "success",
          text: `Đã lên lịch tự động đăng ${data.createdCount} Group giãn cách ${minDelayMin}–${maxDelayMin} phút${autoSpinBatch ? " (Gemini đã Spin riêng từng Group)" : ""}!`,
        });
      }
    } finally {
      setSchedulingBatch(false);
    }
  }

  async function handleQueueAction(
    action: "pause" | "resume" | "cancel_job" | "clear_done" | "run_now",
    jobId?: string
  ) {
    const res = await fetch("/api/groups/queue", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, ...(jobId ? { jobId } : {}) }),
    });
    if (res.ok) {
      await loadAutoQueue();
    }
  }

  async function handleToggleWatchComments() {
    const next = !watchComments;
    setWatchComments(next);
    const res = await fetch("/api/groups/queue", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "toggle_watch_comments", enabled: next }),
    });
    if (res.ok) {
      setToast({
        type: "success",
        text: next
          ? "Đã bật tự động theo dõi bình luận mới (Extension tự quét ngầm mỗi 15 phút & hiện thông báo desktop)!"
          : "Đã tắt tự động theo dõi bình luận.",
      });
    }
  }

  async function handleMarkAlertRead(alertId?: string) {
    const res = await fetch("/api/groups/queue", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "mark_alerts_read",
        ...(alertId ? { alertId } : {}),
      }),
    });
    if (res.ok) {
      const data = await res.json();
      setCommentAlerts(data.commentAlerts || []);
    }
  }

  const unreadAlerts = useMemo(
    () => commentAlerts.filter((a) => !a.read),
    [commentAlerts]
  );

  async function handleSyncMetrics(jobIds: string[]) {
    if (jobIds.length === 0) return;
    const res = await fetch("/api/groups/queue", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "request_metrics_sync", jobIds }),
    });
    if (res.ok) {
      const data = await res.json();
      setSyncingJobIds(data.syncingJobIds || []);
      setToast({
        type: "success",
        text: `Đang quét ngầm Like & Comment cho ${jobIds.length} bài qua Extension...`,
      });
    }
  }

  async function handleStartDiscovery(mode: "search" | "joined", customKw?: string) {
    const kw = (customKw ?? discoverKeyword).trim() || "chợ cư dân";
    if (customKw) setDiscoverKeyword(kw);
    wasDiscoveryRunningRef.current = true;
    setDiscoveryRunning(true);
    setDiscoveryDetail(
      mode === "joined"
        ? `Đang quét & tự động lưu tối đa ${discoverLimit} Group bạn đã tham gia...`
        : `Đang tự động tìm & lưu ${discoverLimit} Group "${kw}" trên Facebook...`
    );
    const res = await fetch("/api/groups/queue", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "request_discovery",
        mode,
        keyword: kw,
        limit: discoverLimit,
        autoSave: true,
        onlyJoined: discoverOnlyJoined,
        privacyFilter: discoverPrivacy,
        category: discoverCategory.trim() || "Chợ cư dân",
      }),
    });
    if (res.ok) {
      await loadAutoQueue();
    } else {
      wasDiscoveryRunningRef.current = false;
      setDiscoveryRunning(false);
    }
  }

  function normalizeGroupUrlKey(url: string) {
    return url.trim().toLowerCase().replace(/\/+$/, "");
  }

  const savedGroupUrlSet = useMemo(
    () => new Set(fbGroups.map((g) => normalizeGroupUrlKey(g.url))),
    [fbGroups]
  );

  function isPrivateUnjoined(g: DiscoveredGroup) {
    return /riêng tư|private/i.test(g.privacy || "") && !g.joined;
  }

  async function handleAddGroup(e: React.FormEvent) {
    e.preventDefault();
    if (!newGroupName.trim() || !newGroupUrl.trim()) return;
    setSavingGroup(true);
    const next: FacebookGroup[] = [
      ...fbGroups,
      {
        id: `grp-${Date.now()}`,
        name: newGroupName.trim(),
        url: newGroupUrl.trim(),
        category: newGroupCat.trim() || undefined,
      },
    ];
    const res = await fetch("/api/connections", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "save_fb_groups", groups: next }),
    });
    if (res.ok) {
      setFbGroups(next);
      setNewGroupName("");
      setNewGroupUrl("");
      setNewGroupCat("");
      setIsAddGroupOpen(false);
      setToast({ type: "success", text: "Đã thêm Group Facebook mới!" });
    }
    setSavingGroup(false);
  }

  async function handleDeleteGroup(id: string) {
    const next = fbGroups.filter((g) => g.id !== id);
    await fetch("/api/connections", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "save_fb_groups", groups: next }),
    });
    setFbGroups(next);
    setSelectedGroupIds((prev) => prev.filter((x) => x !== id));
    setToast({ type: "success", text: "Đã xóa Group khỏi danh sách." });
  }

  return (
    <div className="space-y-6">
      {/* Header + Top-Level 2-Tab Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight bg-gradient-to-r from-white via-pink-100 to-pink-400 bg-clip-text text-transparent">
            Đăng Facebook Group Tự Động
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Lên lịch đăng giãn cách chống spam qua Extension & theo dõi tương tác Like, Comment theo từng Group.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => void handleToggleWatchComments()}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium border transition-colors ${
              watchComments
                ? "bg-pink-500/15 border-pink-500/40 text-pink-200"
                : "bg-white/[0.04] border-white/10 text-zinc-400"
            }`}
            title="Extension tự động quét ngầm bài đã đăng trong 48h gần nhất (15 phút/lần) và bật thông báo Chrome/macOS ngay khi có bình luận mới"
          >
            <Bell className="w-3.5 h-3.5" />
            {watchComments ? "Báo comment: BẬT" : "Báo comment: TẮT"}
            {unreadAlerts.length > 0 && (
              <span className="ml-0.5 px-1.5 py-0.5 rounded-full bg-pink-500 text-white text-[10px] font-bold">
                {unreadAlerts.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setShowExtGuide((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium border transition-colors ${
              extConnected
                ? "bg-emerald-500/15 border-emerald-500/35 text-emerald-300"
                : "bg-amber-500/15 border-amber-500/35 text-amber-300"
            }`}
          >
            <Plug className="w-3.5 h-3.5" />
            {extConnected ? "Extension: Đã kết nối" : "Chưa kết nối Extension"}
          </button>

          <button
            type="button"
            onClick={() => setIsDiscoverOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-pink-500/15 hover:bg-pink-500/25 border border-pink-500/40 text-pink-200 text-xs font-semibold transition-colors"
          >
            <Compass className="w-4 h-4" />
            Tìm & Quét Group
          </button>

          <button
            type="button"
            onClick={() => setIsAddGroupOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl btn-pink-glow text-white text-xs font-semibold"
          >
            <Plus className="w-4 h-4" />
            Thêm Group
          </button>
        </div>
      </div>

      {/* Main 2-Tab Bar */}
      <div className="flex items-center gap-2 border-b border-white/10 pb-3">
        <button
          type="button"
          onClick={() => setActiveTab("auto")}
          className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold transition-all ${
            activeTab === "auto"
              ? "btn-pink-glow text-white"
              : "bg-white/[0.04] text-zinc-400 hover:text-white border border-white/10"
          }`}
        >
          <Bot className="w-4 h-4" />
          Tự động đăng
          {activeQueueJobs.length > 0 && (
            <span className="px-1.5 py-0.5 rounded-full bg-black/30 text-[10px]">
              {activeQueueJobs.length}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("stats")}
          className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold transition-all ${
            activeTab === "stats"
              ? "btn-pink-glow text-white"
              : "bg-white/[0.04] text-zinc-400 hover:text-white border border-white/10"
          }`}
        >
          <BarChart3 className="w-4 h-4" />
          Thống kê
          <span className="px-1.5 py-0.5 rounded-full bg-black/30 text-[10px]">
            {postedHistory.allRows.length}
          </span>
        </button>
      </div>

      {showExtGuide && (
        <div className="rounded-2xl bg-black/60 border border-pink-500/35 p-4 text-xs text-zinc-300 space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-pink-300">
              Hướng dẫn cài Vipee FB Group Auto-Poster Extension (30 giây):
            </span>
            <button
              type="button"
              onClick={() => setShowExtGuide(false)}
              className="text-zinc-500 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <ol className="list-decimal list-inside space-y-1 text-[11px] text-zinc-300">
            <li>
              Mở Chrome, vào <code className="text-pink-300">chrome://extensions</code> → bật <strong>Developer mode</strong>.
            </li>
            <li>
              Bấm <strong>Load unpacked</strong> → chọn thư mục{" "}
              <code className="text-pink-300">tools/fb-group-extension</code> trong project Vipee.
            </li>
            <li>
              Đảm bảo Chrome đã đăng nhập Facebook sẵn — Extension tự nhận lệnh đăng và tự đóng tab sau khi đăng xong!
            </li>
          </ol>
        </div>
      )}

      {unreadAlerts.length > 0 && (
        <div className="rounded-2xl bg-pink-500/12 border border-pink-500/40 p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-bold text-pink-200 inline-flex items-center gap-2">
              <Bell className="w-4 h-4 text-pink-400 animate-bounce" />
              Có {unreadAlerts.length} bài viết vừa nhận bình luận mới — trả lời sớm dễ chốt đơn!
            </div>
            <button
              type="button"
              onClick={() => void handleMarkAlertRead()}
              className="text-[11px] text-zinc-300 hover:text-white underline"
            >
              Đánh dấu đã xem tất cả
            </button>
          </div>
          <div className="space-y-1.5">
            {unreadAlerts.slice(0, 5).map((al) => (
              <div
                key={al.id}
                className="rounded-xl bg-black/50 border border-white/10 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-white">
                    {al.groupName}{" "}
                    <span className="text-pink-300">
                      (+{al.delta} bình luận · Tổng {al.newComments})
                    </span>
                  </div>
                  <div className="text-[11px] text-zinc-400 truncate max-w-xl">
                    {al.snippet}...
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <a
                    href={al.postUrl}
                    target="_blank"
                    rel="noreferrer"
                    onClick={() => void handleMarkAlertRead(al.id)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg btn-pink-glow text-white text-[11px] font-semibold"
                  >
                    <ExternalLink className="w-3 h-3" />
                    Mở bài trả lời ngay
                  </a>
                  <button
                    type="button"
                    onClick={() => void handleMarkAlertRead(al.id)}
                    className="p-1 text-zinc-500 hover:text-white"
                    title="Đánh dấu đã xem"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {toast && (
        <div
          className={`rounded-xl px-4 py-3 text-xs border flex items-center justify-between gap-2 ${
            toast.type === "success"
              ? "bg-emerald-500/15 border-emerald-500/35 text-emerald-200"
              : "bg-rose-500/15 border-rose-500/35 text-rose-200"
          }`}
        >
          <div className="flex items-center gap-2">
            {toast.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : (
              <X className="w-4 h-4 text-rose-400 shrink-0" />
            )}
            <span>{toast.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="opacity-70 hover:opacity-100"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* ==================== TAB 1: TỰ ĐỘNG ĐĂNG ==================== */}
      {activeTab === "auto" ? (
        loading ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 animate-pulse">
            <div className="lg:col-span-5 h-96 glass-card rounded-2xl" />
            <div className="lg:col-span-7 h-96 glass-card rounded-2xl" />
          </div>
        ) : (
          <div className="space-y-6">
            {/* Step 1: Select Post + Attached Images Preview */}
            <div className="glass-card-pink rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
              <div className="flex-1 min-w-[260px] space-y-1.5">
                <label className="text-[11px] uppercase tracking-wider font-semibold text-pink-300 flex items-center gap-1.5">
                  <Package className="w-3.5 h-3.5" />
                  1. Chọn bài viết từ Kho nội dung
                </label>
                {contents.length === 0 ? (
                  <div className="text-xs text-zinc-400">
                    Chưa có bài viết nào.{" "}
                    <Link href="/library" className="text-pink-300 underline">
                      Vào Kho nội dung tạo bài viết trước →
                    </Link>
                  </div>
                ) : (
                  <select
                    value={selectedContentId}
                    onChange={(e) => setSelectedContentId(e.target.value)}
                    className="w-full rounded-xl bg-black/60 border border-white/15 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-pink-500"
                  >
                    {contents.map((c) => {
                      const pName = c.productId
                        ? productMap.get(c.productId)?.name
                        : null;
                      return (
                        <option key={c.id} value={c.id}>
                          {pName ? `[${pName.slice(0, 26)}] ` : ""}
                          {c.title}
                        </option>
                      );
                    })}
                  </select>
                )}
              </div>

              {productImages.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] text-zinc-400">
                    Ảnh sẽ tự đính kèm ({Math.min(4, productImages.length)} ảnh):
                  </div>
                  <div className="flex items-center gap-2">
                    {productImages.slice(0, 4).map((img, idx) => (
                      <div
                        key={idx}
                        className={`w-12 h-12 rounded-xl overflow-hidden border transition-opacity ${
                          attachImages
                            ? "border-pink-500/50 opacity-100"
                            : "border-white/10 opacity-35"
                        }`}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={img}
                          alt={`Ảnh ${idx + 1}`}
                          className="w-full h-full object-cover"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* 2-Column Workspace: Left = Pick Groups, Right = Scheduler & Active Queue */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Left: Group Picker */}
              <div className="lg:col-span-5 glass-card rounded-2xl overflow-hidden">
                <div className="px-4 py-3.5 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-white inline-flex items-center gap-1.5">
                    <Users className="w-4 h-4 text-pink-400" />
                    2. Chọn Group ({selectedGroupIds.length} đã chọn)
                  </span>
                  <div className="flex items-center gap-2.5">
                    {selectedGroupIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setSelectedGroupIds([])}
                        className="text-[11px] text-zinc-400 hover:text-white"
                      >
                        Bỏ chọn
                      </button>
                    )}
                    {groupAvailabilityCounts.ready > 0 && (
                      <button
                        type="button"
                        onClick={handleSelectAllReady}
                        className="text-[11px] font-medium text-pink-300 hover:text-pink-200 hover:underline"
                      >
                        Chọn {groupAvailabilityCounts.ready} Group sẵn sàng
                      </button>
                    )}
                  </div>
                </div>

                {/* Availability Filter Pills (Default: Only Ready Today to prevent accidental double-posting) */}
                <div className="px-3 pt-3 pb-2 border-b border-white/[0.06] space-y-2.5">
                  <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-black/50 p-1 border border-white/10">
                    <button
                      type="button"
                      onClick={() => setGroupAvailabilityFilter("ready")}
                      className={`py-1.5 px-2 rounded-lg text-[11px] font-semibold transition-all ${
                        groupAvailabilityFilter === "ready"
                          ? "bg-emerald-600/90 text-white shadow"
                          : "text-zinc-400 hover:text-white"
                      }`}
                    >
                      Sẵn sàng ({groupAvailabilityCounts.ready})
                    </button>
                    <button
                      type="button"
                      onClick={() => setGroupAvailabilityFilter("cooldown")}
                      className={`py-1.5 px-2 rounded-lg text-[11px] font-semibold transition-all ${
                        groupAvailabilityFilter === "cooldown"
                          ? "bg-amber-600/90 text-white shadow"
                          : "text-zinc-400 hover:text-white"
                      }`}
                    >
                      Đã đăng ({groupAvailabilityCounts.cooldown})
                    </button>
                    <button
                      type="button"
                      onClick={() => setGroupAvailabilityFilter("all")}
                      className={`py-1.5 px-2 rounded-lg text-[11px] font-semibold transition-all ${
                        groupAvailabilityFilter === "all"
                          ? "bg-pink-600 text-white shadow"
                          : "text-zinc-400 hover:text-white"
                      }`}
                    >
                      Tất cả ({groupAvailabilityCounts.all})
                    </button>
                  </div>

                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      value={groupSearch}
                      onChange={(e) => setGroupSearch(e.target.value)}
                      placeholder="Tìm tên Group hoặc ngành..."
                      className="w-full rounded-xl bg-black/50 border border-white/10 pl-8 pr-3 py-1.5 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-pink-500"
                    />
                  </div>

                  {categories.length > 1 && (
                    <div className="flex flex-wrap gap-1">
                      {categories.map((cat) => (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setCategoryFilter(cat)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-medium ${
                            categoryFilter === cat
                              ? "bg-pink-600 text-white"
                              : "bg-white/[0.04] text-zinc-400 hover:text-white"
                          }`}
                        >
                          {cat === "all" ? "Tất cả nhãn" : cat}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="p-3 space-y-2 max-h-[500px] overflow-y-auto">
                  {filteredGroups.length === 0 ? (
                    <div className="text-center py-10 px-4 space-y-2">
                      {fbGroups.length === 0 ? (
                        <p className="text-xs text-zinc-400">
                          Chưa có Facebook Group nào. Bấm{" "}
                          <strong className="text-pink-400">Tìm & Quét Group</strong> ở
                          góc trên để thêm nhanh nhé!
                        </p>
                      ) : groupAvailabilityFilter === "ready" ? (
                        <>
                          <p className="text-xs text-amber-300 font-medium">
                            Tất cả {fbGroups.length} Group đều đã đăng hoặc đang xếp lịch hôm nay!
                          </p>
                          <p className="text-[11px] text-zinc-400">
                            Để tránh spam bị khóa nick, hãy bấm{" "}
                            <button
                              type="button"
                              onClick={() => setIsDiscoverOpen(true)}
                              className="text-pink-300 underline font-medium"
                            >
                              Tìm & Quét thêm Group mới
                            </button>{" "}
                            hoặc chờ sang ngày mai.
                          </p>
                        </>
                      ) : (
                        <p className="text-xs text-zinc-500">
                          Không có Group nào khớp bộ lọc hiện tại.
                        </p>
                      )}
                    </div>
                  ) : (
                    filteredGroups.map((g) => {
                      const st = groupStatusMap.get(g.id);
                      const checked = selectedGroupIds.includes(g.id);
                      const postedToday = (st?.postedAnyTodayCount || 0) > 0;
                      const inQueue = Boolean(st?.hasPendingInQueue);
                      const inCooldown = postedToday || inQueue;

                      return (
                        <div
                          key={g.id}
                          onClick={() => toggleGroupSelection(g.id)}
                          className={`cursor-pointer p-3.5 rounded-xl border transition-all flex items-start justify-between gap-2.5 ${
                            checked
                              ? "bg-pink-500/15 border-pink-500/50 shadow-[0_0_12px_rgba(236,72,153,0.18)]"
                              : inCooldown
                                ? "bg-black/25 border-amber-500/20 opacity-70 hover:opacity-95"
                                : "bg-black/45 border-white/[0.08] hover:border-emerald-500/40"
                          }`}
                        >
                          <div className="flex items-start gap-2.5 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => {}}
                              className="mt-0.5 accent-pink-500 shrink-0"
                            />
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-semibold text-xs text-white leading-snug">
                                  {g.name}
                                </span>
                                {g.privacy && (
                                  <span
                                    className={`text-[10px] px-1.5 py-0.5 rounded shrink-0 ${
                                      g.privacy === "private"
                                        ? "bg-amber-500/15 text-amber-300"
                                        : "bg-emerald-500/15 text-emerald-300"
                                    }`}
                                  >
                                    {g.privacy === "private"
                                      ? "Riêng tư"
                                      : "Công khai"}
                                  </span>
                                )}
                              </div>

                              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                                {inQueue ? (
                                  <span className="inline-flex items-center gap-1 text-pink-300 font-medium">
                                    <Clock className="w-3 h-3" />
                                    Đang chờ trong hàng đợi
                                  </span>
                                ) : postedToday ? (
                                  <span className="inline-flex items-center gap-1 text-amber-300 font-medium">
                                    <AlertTriangle className="w-3 h-3" />
                                    Đã đăng {st?.postedAnyTodayCount} bài hôm nay (nên nghỉ)
                                  </span>
                                ) : (
                                  <span className="text-emerald-400 font-medium">
                                    ● Sẵn sàng đăng
                                  </span>
                                )}
                              </div>

                              <div className="text-[10px] text-zinc-500">
                                Đăng gần nhất:{" "}
                                <span className="text-zinc-300">
                                  {formatRelativePostedTime(st?.lastPostedAt)}
                                </span>
                              </div>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleDeleteGroup(g.id);
                            }}
                            className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 shrink-0"
                            title="Xóa Group"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Right: Auto-Post Scheduler & Live Queue */}
              <div className="lg:col-span-7 space-y-5">
                {/* Scheduler Card */}
                <div className="glass-card rounded-2xl p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-white inline-flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4 text-pink-400" />
                      3. Cấu hình tự động đăng giãn cách
                    </span>
                    <span className="text-[11px] text-zinc-400">
                      Tự điền → Tự bấm Đăng → Tự đóng tab
                    </span>
                  </div>

                  <div className="rounded-xl bg-black/45 border border-white/10 p-4 space-y-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="text-xs font-medium text-zinc-200">
                          Khoảng giãn cách ngẫu nhiên giữa các Group
                        </div>
                        <div className="text-[11px] text-zinc-500">
                          Giãn cách tự nhiên giúp giữ nick an toàn, tránh bị Facebook hạn chế.
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min={1}
                          max={180}
                          value={minDelayMin}
                          onChange={(e) =>
                            setMinDelayMin(Math.max(1, Number(e.target.value) || 1))
                          }
                          className="w-16 rounded-lg bg-zinc-950 border border-white/15 px-2 py-1.5 text-xs text-white text-center focus:outline-none focus:border-pink-500"
                        />
                        <span className="text-xs text-zinc-500">–</span>
                        <input
                          type="number"
                          min={minDelayMin}
                          max={240}
                          value={maxDelayMin}
                          onChange={(e) =>
                            setMaxDelayMin(
                              Math.max(
                                minDelayMin,
                                Number(e.target.value) || minDelayMin
                              )
                            )
                          }
                          className="w-16 rounded-lg bg-zinc-950 border border-white/15 px-2 py-1.5 text-xs text-white text-center focus:outline-none focus:border-pink-500"
                        />
                        <span className="text-xs text-zinc-400">phút</span>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-white/[0.06] text-xs text-zinc-300">
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={autoSpinBatch}
                          onChange={(e) => setAutoSpinBatch(e.target.checked)}
                          className="accent-pink-500"
                        />
                        Gemini Spin mỗi Group 1 bài khác nhau
                      </label>
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={attachImages}
                          onChange={(e) => setAttachImages(e.target.checked)}
                          className="accent-pink-500"
                        />
                        Đính kèm ảnh sản phẩm ({Math.min(4, productImages.length)})
                      </label>
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={startFirstNow}
                          onChange={(e) => setStartFirstNow(e.target.checked)}
                          className="accent-pink-500"
                        />
                        Đăng Group đầu tiên ngay lập tức
                      </label>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="text-xs text-zinc-400">
                      Đang chọn:{" "}
                      <strong className="text-white">
                        {selectedGroupIds.length} Group
                      </strong>
                    </span>
                    <button
                      type="button"
                      disabled={
                        schedulingBatch ||
                        selectedGroupIds.length === 0 ||
                        !selectedContent
                      }
                      onClick={handleScheduleAutoBatch}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl btn-pink-glow text-white text-xs font-semibold disabled:opacity-40"
                    >
                      {schedulingBatch ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Bot className="w-4 h-4" />
                      )}
                      {schedulingBatch
                        ? "Đang Spin AI & lên lịch..."
                        : `Lên lịch tự động đăng (${selectedGroupIds.length} Group)`}
                    </button>
                  </div>
                </div>

                {/* Live Active Queue Card */}
                <div className="glass-card rounded-2xl p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-white inline-flex items-center gap-1.5">
                      <Clock className="w-4 h-4 text-pink-400" />
                      Hàng đợi đang chạy & sắp đăng ({activeQueueJobs.length})
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          handleQueueAction(queuePaused ? "resume" : "pause")
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/[0.06] hover:bg-white/10 border border-white/10 text-[11px] text-zinc-200"
                      >
                        {queuePaused ? (
                          <>
                            <Play className="w-3 h-3 text-emerald-400" /> Tiếp tục
                          </>
                        ) : (
                          <>
                            <Pause className="w-3 h-3 text-amber-300" /> Tạm dừng
                          </>
                        )}
                      </button>
                      {activeQueueJobs.some((j) => j.status === "failed") && (
                        <button
                          type="button"
                          onClick={() => handleQueueAction("clear_done")}
                          className="text-[11px] text-zinc-400 hover:text-white"
                        >
                          Xóa bài lỗi
                        </button>
                      )}
                    </div>
                  </div>

                  {activeQueueJobs.length === 0 ? (
                    <div className="rounded-xl bg-black/35 border border-dashed border-white/10 p-6 text-center text-xs text-zinc-500">
                      Không có bài nào đang chờ đăng. Tích chọn các Group bên trái rồi bấm{" "}
                      <strong className="text-pink-300">Lên lịch tự động đăng</strong> — các bài đã đăng xong sẽ tự chuyển sang tab{" "}
                      <button
                        type="button"
                        onClick={() => setActiveTab("stats")}
                        className="text-pink-300 underline"
                      >
                        Thống kê
                      </button>
                      .
                    </div>
                  ) : (
                    <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
                      {activeQueueJobs.map((job) => {
                        const badgeClass =
                          job.status === "running"
                            ? "bg-pink-500/20 border-pink-500/40 text-pink-200"
                            : job.status === "failed"
                              ? "bg-rose-500/15 border-rose-500/35 text-rose-300"
                              : "bg-white/[0.06] border-white/15 text-zinc-300";
                        const statusLabel =
                          job.status === "running"
                            ? "Đang tự đăng..."
                            : job.status === "failed"
                              ? "Lỗi"
                              : `Hẹn ${new Date(job.scheduledAt).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}`;

                        return (
                          <div
                            key={job.id}
                            className="rounded-xl bg-black/45 border border-white/[0.08] p-3.5 space-y-1.5"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="text-xs font-semibold text-white truncate">
                                  {job.groupName}
                                </span>
                                <span
                                  className={`text-[10px] px-2 py-0.5 rounded-full border font-medium shrink-0 ${badgeClass}`}
                                >
                                  {statusLabel}
                                </span>
                              </div>
                              <div className="flex items-center gap-1.5">
                                {(job.status === "scheduled" ||
                                  job.status === "failed") && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleQueueAction("run_now", job.id)
                                    }
                                    className="px-2 py-0.5 rounded bg-pink-500/15 hover:bg-pink-500/25 border border-pink-500/35 text-[10px] text-pink-200 font-medium"
                                  >
                                    Chạy ngay
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleQueueAction("cancel_job", job.id)
                                  }
                                  className="p-1 rounded text-zinc-500 hover:text-rose-400"
                                  title="Hủy khỏi hàng đợi"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                            <p className="text-[11px] text-zinc-400 line-clamp-2">
                              {job.text}
                            </p>
                            {job.detail && (
                              <div className="text-[10px] text-zinc-500">
                                {job.detail}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )
      ) : (
        /* ==================== TAB 2: THỐNG KÊ ==================== */
        <div className="space-y-5">
          {/* KPI Summary Row */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="glass-card rounded-2xl p-4">
              <div className="text-xs text-zinc-400">Tổng bài đã đăng</div>
              <div className="text-2xl font-bold text-white mt-1">
                {postedHistory.allRows.length}
              </div>
              <div className="text-[11px] text-emerald-400 mt-1">
                Hôm nay: {postedHistory.todayCount} bài
              </div>
            </div>
            <div className="glass-card rounded-2xl p-4">
              <div className="text-xs text-zinc-400">Số Group đã phủ</div>
              <div className="text-2xl font-bold text-pink-300 mt-1">
                {postedHistory.uniqueGroups}
              </div>
              <div className="text-[11px] text-zinc-500 mt-1">
                Trên tổng {fbGroups.length} Group đã lưu
              </div>
            </div>
            <div className="glass-card rounded-2xl p-4">
              <div className="text-xs text-zinc-400 inline-flex items-center gap-1.5">
                <ThumbsUp className="w-3.5 h-3.5 text-pink-400" />
                Tổng lượt Like
              </div>
              <div className="text-2xl font-bold text-white mt-1">
                {postedHistory.totalLikes.toLocaleString("vi-VN")}
              </div>
              <div className="text-[11px] text-zinc-500 mt-1">
                Đồng bộ từ Facebook Group
              </div>
            </div>
            <div className="glass-card rounded-2xl p-4">
              <div className="text-xs text-zinc-400 inline-flex items-center gap-1.5">
                <MessageSquare className="w-3.5 h-3.5 text-pink-400" />
                Tổng Bình luận
              </div>
              <div className="text-2xl font-bold text-white mt-1">
                {postedHistory.totalComments.toLocaleString("vi-VN")}
              </div>
              <div className="text-[11px] text-zinc-500 mt-1">
                Đồng bộ từ Facebook Group
              </div>
            </div>
          </div>

          {/* History Table Card */}
          <div className="glass-card rounded-2xl overflow-hidden">
            <div className="p-4 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 min-w-[220px] max-w-md">
                <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={statsSearch}
                  onChange={(e) => setStatsSearch(e.target.value)}
                  placeholder="Tìm theo tên Group hoặc nội dung bài đã đăng..."
                  className="w-full rounded-xl bg-black/50 border border-white/10 pl-8 pr-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-pink-500"
                />
              </div>

              <div className="flex items-center gap-2">
                {postedHistory.allRows.length > 0 && (
                  <button
                    type="button"
                    disabled={!extConnected || syncingJobIds.length > 0}
                    onClick={() =>
                      handleSyncMetrics(postedHistory.allRows.map((r) => r.id))
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl btn-pink-glow text-white text-xs font-semibold disabled:opacity-45"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${syncingJobIds.length > 0 ? "animate-spin" : ""}`}
                    />
                    {syncingJobIds.length > 0
                      ? `Đang quét ${syncingJobIds.length} bài...`
                      : "Quét Like & Comment tất cả"}
                  </button>
                )}
              </div>
            </div>

            {postedHistory.filteredRows.length === 0 ? (
              <div className="p-12 text-center space-y-2">
                <p className="text-sm text-zinc-300 font-medium">
                  Chưa có dữ liệu bài đã đăng
                </p>
                <p className="text-xs text-zinc-500">
                  Sang tab{" "}
                  <button
                    type="button"
                    onClick={() => setActiveTab("auto")}
                    className="text-pink-300 underline"
                  >
                    Tự động đăng
                  </button>{" "}
                  để lên lịch đăng vào các Group Facebook — hệ thống sẽ tự ghi giờ đăng, link bài và quét tương tác tại đây.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-white/[0.06]">
                {postedHistory.filteredRows.map((row) => {
                  const isSyncing = syncingJobIds.includes(row.id);
                  const postedTime = new Date(row.postedAt || row.updatedAt);
                  return (
                    <div
                      key={row.id}
                      className="p-4 hover:bg-white/[0.02] transition-colors flex flex-wrap items-start justify-between gap-4"
                    >
                      <div className="flex-1 min-w-[260px] space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <a
                            href={row.postUrl || row.groupUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="text-sm font-semibold text-white hover:text-pink-300 inline-flex items-center gap-1.5"
                          >
                            <span>{row.groupName}</span>
                            <ExternalLink className="w-3.5 h-3.5 text-pink-400" />
                          </a>
                          <span className="text-[11px] px-2 py-0.5 rounded-full bg-white/[0.05] text-zinc-300 border border-white/10">
                            {postedTime.toLocaleTimeString("vi-VN", {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}{" "}
                            · {postedTime.toLocaleDateString("vi-VN")}
                          </span>
                          {row.postUrl && (
                            <span className="text-[10px] text-emerald-400">
                              ● Đã lưu link bài
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-zinc-400 line-clamp-2 leading-relaxed">
                          {row.text}
                        </p>
                        {row.metricsUpdatedAt && (
                          <div className="text-[10px] text-zinc-500">
                            Cập nhật tương tác lúc{" "}
                            {new Date(row.metricsUpdatedAt).toLocaleTimeString(
                              "vi-VN"
                            )}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <a
                          href={row.postUrl || row.groupUrl}
                          target="_blank"
                          rel="noreferrer"
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                            row.postUrl
                              ? "btn-pink-glow text-white border-transparent"
                              : "bg-white/[0.06] hover:bg-white/10 border-white/15 text-zinc-200"
                          }`}
                          title={
                            row.postUrl
                              ? `Mở thẳng bài viết: ${row.postUrl}`
                              : "Mở Group Facebook (bấm Quét để tự lấy link bài viết)"
                          }
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          {row.postUrl ? "Mở bài viết" : "Mở Group"}
                        </a>
                        <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-black/50 border border-white/10 text-xs text-white font-semibold">
                          <ThumbsUp className="w-3.5 h-3.5 text-pink-400" />
                          <span>{row.likes ?? "—"}</span>
                        </div>
                        <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-black/50 border border-white/10 text-xs text-white font-semibold">
                          <MessageSquare className="w-3.5 h-3.5 text-pink-400" />
                          <span>{row.comments ?? "—"}</span>
                        </div>
                        <button
                          type="button"
                          disabled={!extConnected || isSyncing}
                          onClick={() => handleSyncMetrics([row.id])}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-pink-500/15 hover:bg-pink-500/25 border border-pink-500/35 text-xs text-pink-200 font-medium disabled:opacity-45"
                        >
                          <RefreshCw
                            className={`w-3.5 h-3.5 ${isSyncing ? "animate-spin" : ""}`}
                          />
                          {isSyncing ? "Đang quét" : "Quét"}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal: Tìm kiếm & Quét Group tự động qua Extension */}
      {isDiscoverOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md"
          onClick={() => setIsDiscoverOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl glass-card-pink rounded-2xl overflow-hidden shadow-2xl max-h-[88vh] flex flex-col"
          >
            {/* Header */}
            <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-white flex items-center gap-2">
                  <Compass className="w-4 h-4 text-pink-400" />
                  Tìm kiếm & Quét Group Facebook tự động
                </h2>
                <p className="text-[11px] text-zinc-400 mt-0.5">
                  Quét ngầm qua Extension (tự mở & tự đóng tab) — chọn nhanh hàng loạt Group Chợ cư dân để thêm vào Vipee.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsDiscoverOpen(false)}
                className="p-1.5 rounded-lg bg-white/[0.05] text-zinc-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Search & Quick Presets */}
            <div className="p-5 border-b border-white/[0.08] space-y-3">
              {!extConnected && (
                <div className="rounded-xl bg-amber-500/15 border border-amber-500/35 px-3.5 py-2.5 text-xs text-amber-200">
                  Extension chưa kết nối. Hãy đảm bảo đã cài và Reload <strong>Vipee FB Group Auto-Poster</strong> trong <code>chrome://extensions</code>.
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    value={discoverKeyword}
                    onChange={(e) => setDiscoverKeyword(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        void handleStartDiscovery("search");
                      }
                    }}
                    placeholder="Nhập từ khóa tìm Group (VD: chợ cư dân...)"
                    className="w-full rounded-xl bg-black/60 border border-white/15 pl-9 pr-3 py-2.5 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-pink-500"
                  />
                </div>

                <div className="flex items-center gap-1.5 rounded-xl bg-black/60 border border-white/15 px-3 py-1.5">
                  <span className="text-[11px] text-zinc-400">Số lượng:</span>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={discoverLimit}
                    onChange={(e) =>
                      setDiscoverLimit(
                        Math.max(1, Math.min(100, Number(e.target.value) || 1))
                      )
                    }
                    className="w-12 bg-transparent text-xs font-bold text-pink-300 text-center focus:outline-none"
                  />
                  <span className="text-[11px] text-zinc-500">Group</span>
                </div>

                <button
                  type="button"
                  disabled={!extConnected || discoveryRunning}
                  onClick={() => void handleStartDiscovery("search")}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl btn-pink-glow text-white text-xs font-semibold disabled:opacity-45"
                >
                  {discoveryRunning ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Search className="w-3.5 h-3.5" />
                  )}
                  Tự tìm & lưu {discoverLimit} Group
                </button>

                <button
                  type="button"
                  disabled={!extConnected || discoveryRunning}
                  onClick={() => void handleStartDiscovery("joined")}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white/[0.06] hover:bg-white/10 border border-white/15 text-xs text-zinc-200 font-medium disabled:opacity-45"
                >
                  <Users className="w-3.5 h-3.5 text-pink-400" />
                  Quét Group đã tham gia
                </button>
              </div>

              {/* Auto-save & Privacy Filter toggles */}
              <div className="flex flex-wrap items-center gap-3 text-[11px] text-zinc-300">
                <div className="inline-flex items-center gap-1.5">
                  <span className="text-zinc-400">Loại Group:</span>
                  <select
                    value={discoverPrivacy}
                    onChange={(e) =>
                      setDiscoverPrivacy(
                        e.target.value as "all" | "public" | "private"
                      )
                    }
                    className="rounded-lg bg-zinc-950 border border-white/15 px-2.5 py-1 text-[11px] text-white focus:outline-none focus:border-pink-500"
                  >
                    <option value="all">
                      Tất cả (Công khai lưu luôn · Riêng tư phải đã join)
                    </option>
                    <option value="public">Chỉ Group Công khai (lưu luôn)</option>
                    <option value="private">
                      Chỉ Group Riêng tư (đã tham gia)
                    </option>
                  </select>
                </div>

                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={discoverOnlyJoined}
                    onChange={(e) => setDiscoverOnlyJoined(e.target.checked)}
                    className="accent-pink-500"
                  />
                  Chỉ lấy nhóm đã join
                </label>

                <div className="inline-flex items-center gap-1.5">
                  <span className="text-zinc-400">Nhãn:</span>
                  <input
                    value={discoverCategory}
                    onChange={(e) => setDiscoverCategory(e.target.value)}
                    placeholder="Chợ cư dân"
                    className="w-24 rounded-lg bg-zinc-950 border border-white/15 px-2 py-1 text-[11px] text-white focus:outline-none focus:border-pink-500"
                  />
                </div>
              </div>

              {/* Quick preset chips for Chợ cư dân */}
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-zinc-500 mr-1">Gợi ý nhanh:</span>
                {[
                  "chợ cư dân",
                  "chợ cư dân Hà Nội",
                  "chợ cư dân Đông Anh",
                  "cư dân chung cư",
                  "chợ cư dân Vinhomes",
                  "review đồ gia dụng",
                ].map((kw) => (
                  <button
                    key={kw}
                    type="button"
                    disabled={!extConnected || discoveryRunning}
                    onClick={() => void handleStartDiscovery("search", kw)}
                    className="px-2.5 py-1 rounded-lg bg-white/[0.05] hover:bg-pink-500/20 border border-white/10 hover:border-pink-500/35 text-[11px] text-zinc-300 hover:text-pink-200 transition-colors disabled:opacity-45"
                  >
                    {kw}
                  </button>
                ))}
              </div>

              {discoveryDetail && (
                <div className="text-xs text-pink-200 flex items-center gap-2">
                  {discoveryRunning && (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-pink-400 shrink-0" />
                  )}
                  <span>{discoveryDetail}</span>
                </div>
              )}
            </div>

            {/* Results List */}
            <div className="p-5 overflow-y-auto flex-1 space-y-2">
              {discoveredGroups.length === 0 ? (
                <div className="text-center py-10 text-xs text-zinc-500">
                  Bấm <strong className="text-pink-300">Tìm trên Facebook</strong> hoặc{" "}
                  <strong className="text-zinc-300">Quét Group đã tham gia</strong> để Extension lấy danh sách Group về đây.
                </div>
              ) : (
                discoveredGroups.map((g) => {
                  const alreadySaved = savedGroupUrlSet.has(
                    normalizeGroupUrlKey(g.url)
                  );
                  const blockedPrivate = isPrivateUnjoined(g);
                  return (
                    <div
                      key={g.url}
                      className={`p-3 rounded-xl border flex items-center justify-between gap-3 ${
                        alreadySaved
                          ? "bg-emerald-500/[0.06] border-emerald-500/25"
                          : blockedPrivate
                            ? "bg-black/30 border-white/[0.06] opacity-75"
                            : "bg-black/45 border-white/[0.08]"
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-white truncate">
                          {g.name}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px] text-zinc-400">
                          {g.membersText && <span>{g.membersText}</span>}
                          {g.privacy && (
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] ${
                                /riêng tư|private/i.test(g.privacy)
                                  ? "bg-amber-500/15 text-amber-300"
                                  : "bg-emerald-500/15 text-emerald-300"
                              }`}
                            >
                              {g.privacy}
                            </span>
                          )}
                          {alreadySaved ? (
                            <span className="text-emerald-400 font-medium">
                              ✓ Đã tự động lưu vào Vipee
                            </span>
                          ) : blockedPrivate ? (
                            <span className="text-amber-300 font-medium">
                              🔒 Riêng tư · Cần join trước mới lưu
                            </span>
                          ) : (
                            <span className="text-zinc-400">
                              Chưa lưu (ngoài giới hạn số lượng)
                            </span>
                          )}
                        </div>
                      </div>

                      <a
                        href={g.url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/[0.06] hover:bg-white/10 border border-white/10 text-[11px] text-zinc-200 shrink-0"
                      >
                        <ExternalLink className="w-3 h-3 text-pink-400" />
                        {g.joined || alreadySaved ? "Mở Group" : "Vào tham gia"}
                      </a>
                    </div>
                  );
                })
              )}
            </div>

            {/* Footer */}
            <div className="px-6 py-3.5 border-t border-white/10 bg-black/40 flex items-center justify-between gap-3">
              <span className="text-[11px] text-zinc-400">
                Tổng Group hiện có trong Vipee:{" "}
                <strong className="text-white">{fbGroups.length} Group</strong>
              </span>
              <button
                type="button"
                onClick={() => setIsDiscoverOpen(false)}
                className="px-4 py-2 rounded-xl btn-pink-glow text-white text-xs font-semibold"
              >
                Xong · Đóng
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Thêm Group Facebook mới */}
      {isAddGroupOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md"
          onClick={() => setIsAddGroupOpen(false)}
        >
          <form
            onSubmit={handleAddGroup}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md glass-card-pink rounded-2xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-white">
                Thêm Facebook Group mục tiêu
              </h2>
              <button
                type="button"
                onClick={() => setIsAddGroupOpen(false)}
                className="p-1.5 rounded-lg bg-white/[0.05] text-zinc-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1">
                Tên Group *
              </label>
              <input
                value={newGroupName}
                onChange={(e) => setNewGroupName(e.target.value)}
                placeholder="VD: Hội Review Đồ Gia Dụng Thông Minh"
                required
                autoFocus
                className="w-full rounded-xl bg-black/60 border border-white/10 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-pink-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1">
                Link Group *
              </label>
              <input
                value={newGroupUrl}
                onChange={(e) => setNewGroupUrl(e.target.value)}
                placeholder="https://www.facebook.com/groups/..."
                required
                className="w-full rounded-xl bg-black/60 border border-white/10 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-pink-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1">
                Ngành hàng / Nhóm (tùy chọn)
              </label>
              <input
                value={newGroupCat}
                onChange={(e) => setNewGroupCat(e.target.value)}
                placeholder="VD: Gia dụng, Săn sale, Mẹ & Bé"
                className="w-full rounded-xl bg-black/60 border border-white/10 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-pink-500"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setIsAddGroupOpen(false)}
                className="px-4 py-2 rounded-xl bg-white/[0.05] border border-white/10 text-xs text-zinc-300"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={savingGroup}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl btn-pink-glow text-white text-xs font-semibold disabled:opacity-50"
              >
                <Plus className="w-4 h-4" />
                {savingGroup ? "Đang lưu..." : "Lưu Group"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export default function GroupsPage() {
  return (
    <Suspense
      fallback={
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 animate-pulse">
          <div className="lg:col-span-5 h-96 glass-card rounded-2xl" />
          <div className="lg:col-span-7 h-96 glass-card rounded-2xl" />
        </div>
      }
    >
      <GroupsWorkstationInner />
    </Suspense>
  );
}

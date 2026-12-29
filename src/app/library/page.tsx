"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ArrowUpDown,
  Calendar,
  CheckCircle2,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  FileText,
  Film,
  Layers,
  Link2,
  Loader2,
  Package,
  Plus,
  RefreshCw,
  Save,
  Search,
  Send,
  Sparkles,
  Trash2,
  Users,
  X,
} from "lucide-react";
import type {
  ChannelConnection,
  ContentFormat,
  ContentItem,
  ContentStatus,
  FacebookGroup,
  FacebookPageAccount,
  PlatformId,
  Product,
  VideoAffiliateLink,
} from "@/types/domain";
import { VideoStudioModal } from "@/components/video/VideoStudioModal";
import { showToast } from "@/components/ToastHost";

const PLATFORM_META: {
  id: PlatformId;
  label: string;
  badge: string;
  defaultFormat: ContentFormat;
}[] = [
  {
    id: "facebook",
    label: "Facebook",
    badge: "bg-blue-500/15 text-blue-300 border-blue-500/30",
    defaultFormat: "fb_sales_post",
  },
  {
    id: "threads",
    label: "Threads",
    badge: "bg-zinc-800 text-zinc-200 border-zinc-700",
    defaultFormat: "threads_hook",
  },
  {
    id: "tiktok",
    label: "TikTok",
    badge: "bg-pink-500/15 text-pink-300 border-pink-500/30",
    defaultFormat: "tiktok_script",
  },
  {
    id: "shopee",
    label: "Shopee",
    badge: "bg-orange-500/15 text-orange-300 border-orange-500/30",
    defaultFormat: "shopee_listing",
  },
];

const GROUP_HOOK_VARIANTS = [
  "Góc chia sẻ thật cho mấy bác trong group đang tìm món này 👇",
  "Có bác nào trong group dùng thử em này chưa, mình mới săn được kèo quá ổn luôn:",
  "Thấy nhiều người hỏi quá nên mình lên nhanh bài review chân thật cho anh chị em tham khảo nhé:",
  "Chia sẻ nhẹ 1 món cực đáng tiền mình mới test gần đây, ai cần cứ lưu lại nha:",
];

type DateFilter = "all" | "today" | "7d" | "30d";
type SortOption = "newest" | "oldest" | "title_asc" | "published_first";

function ContentLibraryInner() {
  const searchParams = useSearchParams();
  const initialProductId = searchParams.get("productId") || "all";

  const [products, setProducts] = useState<Product[]>([]);
  const [contents, setContents] = useState<ContentItem[]>([]);
  const [channels, setChannels] = useState<ChannelConnection[]>([]);
  const [loading, setLoading] = useState(true);

  // 2 Main Tabs: Bài viết | Video
  const [activeTab, setActiveTab] = useState<"posts" | "videos">("posts");

  // Unified Filters & Sort
  const [productFilter, setProductFilter] = useState<string>(initialProductId);
  const [dateFilter, setDateFilter] = useState<DateFilter>("all");
  const [platformFilter, setPlatformFilter] = useState<"all" | PlatformId>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | ContentStatus>("all");
  const [sortBy, setSortBy] = useState<SortOption>("newest");
  const [search, setSearch] = useState("");

  // Modals
  const [isCreatePostModalOpen, setIsCreatePostModalOpen] = useState(false);
  const [createProductId, setCreateProductId] = useState("");
  const [createMode, setCreateMode] = useState<
    "fb_seeding" | "fb_sales_post" | "fb_storytelling" | "batch_4"
  >("fb_seeding");

  const [videoStudioProduct, setVideoStudioProduct] = useState<Product | null>(
    null
  );
  const [isPickVideoProductOpen, setIsPickVideoProductOpen] = useState(false);

  // 1-Click Facebook Group Poster Modal
  const [groupModalItem, setGroupModalItem] = useState<ContentItem | null>(null);
  const [groupHookIndex, setGroupHookIndex] = useState(-1);

  // Confirm Delete Modal
  const [deleteTarget, setDeleteTarget] = useState<ContentItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Inline edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editBody, setEditBody] = useState("");

  const [busy, setBusy] = useState(false);
  const [publishingId, setPublishingId] = useState<string | null>(null);
  const [linkingProductId, setLinkingProductId] = useState<string | null>(null);
  const [togglingPlatformKey, setTogglingPlatformKey] = useState<string | null>(null);
  const [addingLinkForId, setAddingLinkForId] = useState<string | null>(null);
  const [newLinkPlatform, setNewLinkPlatform] = useState<"shopee" | "tiktokshop" | "other">("shopee");
  const [newLinkLabel, setNewLinkLabel] = useState("");
  const [newLinkUrl, setNewLinkUrl] = useState("");
  const [savingLinkId, setSavingLinkId] = useState<string | null>(null);
  const [aigcByVideoId, setAigcByVideoId] = useState<Record<string, boolean>>({});
  const [selectedFbPageByItem, setSelectedFbPageByItem] = useState<Record<string, string>>({});

  const setFeedback = (
    msg: { type: "success" | "error" | "info"; text: string } | null
  ) => {
    if (msg?.text) showToast(msg);
  };

  async function handleTogglePublishedPlatform(
    item: ContentItem,
    platformId: PlatformId
  ) {
    const key = `${item.id}:${platformId}`;
    setTogglingPlatformKey(key);
    try {
      const res = await fetch(`/api/content/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ togglePublishedPlatform: platformId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Không thể cập nhật trạng thái");
      setContents((prev) =>
        prev.map((c) => (c.id === item.id ? data.content : c))
      );
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Lỗi cập nhật trạng thái đăng",
      });
    } finally {
      setTogglingPlatformKey(null);
    }
  }

  async function handleSaveAffiliateLinks(
    item: ContentItem,
    nextLinks: VideoAffiliateLink[]
  ) {
    setSavingLinkId(item.id);
    try {
      const res = await fetch(`/api/content/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ affiliateLinks: nextLinks }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Không thể lưu link sản phẩm");
      setContents((prev) =>
        prev.map((c) => (c.id === item.id ? data.content : c))
      );
      setFeedback({
        type: "success",
        text: "Đã cập nhật danh sách link sản phẩm cho video!",
      });
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Lỗi lưu link sản phẩm",
      });
    } finally {
      setSavingLinkId(null);
    }
  }

  async function handleAddAffiliateLink(item: ContentItem) {
    const url = newLinkUrl.trim();
    if (!url) return;
    const autoPlatform: "shopee" | "tiktokshop" | "other" =
      url.toLowerCase().includes("shopee") || url.toLowerCase().includes("shp.ee") || url.toLowerCase().includes("s.shopee")
        ? "shopee"
        : url.toLowerCase().includes("tiktok")
          ? "tiktokshop"
          : newLinkPlatform;
    const existing = item.affiliateLinks || [];
    const nextLinks: VideoAffiliateLink[] = [
      ...existing,
      {
        id: `lnk-${Date.now()}`,
        platform: autoPlatform,
        label: newLinkLabel.trim(),
        url,
      },
    ];
    await handleSaveAffiliateLinks(item, nextLinks);
    setNewLinkUrl("");
    setNewLinkLabel("");
    setAddingLinkForId(null);
  }

  async function handleRemoveAffiliateLink(item: ContentItem, linkId: string) {
    const nextLinks = (item.affiliateLinks || []).filter((l) => l.id !== linkId);
    await handleSaveAffiliateLinks(item, nextLinks);
  }

  async function handleLinkProduct(item: ContentItem, nextProductId: string) {
    setLinkingProductId(item.id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/content/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productId: nextProductId || null }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Không thể gắn sản phẩm");
      }
      setContents((prev) =>
        prev.map((c) => (c.id === item.id ? data.content : c))
      );
      const linkedName = nextProductId
        ? productMap.get(nextProductId)?.name || "sản phẩm"
        : null;
      setFeedback({
        type: "success",
        text: linkedName
          ? `Đã gắn "${linkedName}" vào nội dung!`
          : "Đã bỏ gắn sản phẩm khỏi nội dung.",
      });
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Lỗi gắn sản phẩm",
      });
    } finally {
      setLinkingProductId(null);
    }
  }

  async function loadAll() {
    try {
      const res = await fetch("/api/content");
      const data = await res.json();
      const prods: Product[] = data.products || [];
      setProducts(prods);
      setContents(data.contents || []);
      setChannels(data.channels || []);
      if (!createProductId && prods.length > 0) {
        setCreateProductId(
          initialProductId !== "all" && prods.some((p) => p.id === initialProductId)
            ? initialProductId
            : prods[0].id
        );
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (initialProductId && initialProductId !== "all") {
      setProductFilter(initialProductId);
      setCreateProductId(initialProductId);
    }
  }, [initialProductId]);

  const productMap = useMemo(
    () => new Map(products.map((p) => [p.id, p])),
    [products]
  );

  const fbChannel = useMemo(
    () => channels.find((c) => c.platform === "facebook"),
    [channels]
  );

  const fbGroups: FacebookGroup[] = useMemo(
    () => fbChannel?.credentials?.groups || [],
    [fbChannel]
  );

  const fbPages: FacebookPageAccount[] = useMemo(() => {
    const pages = Array.isArray(fbChannel?.credentials?.pages)
      ? fbChannel.credentials.pages.filter((p) => p?.pageId && p?.accessToken)
      : [];
    if (pages.length > 0) return pages;
    if (fbChannel?.credentials?.pageId && fbChannel?.credentials?.accessToken) {
      return [
        {
          pageId: fbChannel.credentials.pageId,
          name: fbChannel.accountName || `Page ${fbChannel.credentials.pageId}`,
          accessToken: fbChannel.credentials.accessToken,
        },
      ];
    }
    return [];
  }, [fbChannel]);

  const defaultFbPageId = fbChannel?.credentials?.pageId || fbPages[0]?.pageId || "";

  const postCount = useMemo(
    () => contents.filter((c) => c.mediaType !== "video").length,
    [contents]
  );
  const videoCount = useMemo(
    () => contents.filter((c) => c.mediaType === "video").length,
    [contents]
  );

  const filteredContents = useMemo(() => {
    const q = search.trim().toLowerCase();
    const now = Date.now();
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const list = contents.filter((c) => {
      const isVideo = c.mediaType === "video";
      if (activeTab === "posts" && isVideo) return false;
      if (activeTab === "videos" && !isVideo) return false;

      if (productFilter !== "all" && c.productId !== productFilter) return false;
      if (
        activeTab === "posts" &&
        platformFilter !== "all" &&
        c.platform !== platformFilter
      ) {
        return false;
      }
      if (statusFilter !== "all" && c.status !== statusFilter) return false;

      if (dateFilter !== "all") {
        const createdMs = new Date(c.createdAt).getTime();
        if (dateFilter === "today" && createdMs < startOfToday.getTime()) {
          return false;
        }
        if (dateFilter === "7d" && now - createdMs > 7 * 86400 * 1000) {
          return false;
        }
        if (dateFilter === "30d" && now - createdMs > 30 * 86400 * 1000) {
          return false;
        }
      }

      if (q) {
        const prodName = c.productId
          ? productMap.get(c.productId)?.name.toLowerCase() || ""
          : "";
        if (
          !c.title.toLowerCase().includes(q) &&
          !c.body.toLowerCase().includes(q) &&
          !prodName.includes(q)
        ) {
          return false;
        }
      }
      return true;
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      if (sortBy === "oldest") return a.createdAt.localeCompare(b.createdAt);
      if (sortBy === "title_asc") return a.title.localeCompare(b.title, "vi");
      if (sortBy === "published_first") {
        const score = (s: ContentStatus) => (s === "published" ? 0 : 1);
        const diff = score(a.status) - score(b.status);
        if (diff !== 0) return diff;
      }
      return b.createdAt.localeCompare(a.createdAt);
    });
    return sorted;
  }, [
    contents,
    activeTab,
    productFilter,
    platformFilter,
    statusFilter,
    dateFilter,
    search,
    sortBy,
    productMap,
  ]);

  async function handleCreatePost(e: React.FormEvent) {
    e.preventDefault();
    if (!createProductId) return;
    setBusy(true);
    setFeedback(null);
    try {
      if (createMode === "batch_4") {
        const res = await fetch("/api/content", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "batch_generate",
            productId: createProductId,
            targets: PLATFORM_META.map((p) => ({
              platform: p.id,
              format: p.defaultFormat,
            })),
          }),
        });
        const data = await res.json();
        if (res.ok) {
          setFeedback({
            type: "success",
            text: `Đã sinh đồng loạt ${data.contents?.length || 4} bài đa kênh (FB, Threads, TikTok, Shopee)!`,
          });
          setIsCreatePostModalOpen(false);
          setActiveTab("posts");
          await loadAll();
        } else {
          setFeedback({ type: "error", text: `Lỗi: ${data.error}` });
        }
      } else {
        const res = await fetch("/api/content", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            productId: createProductId,
            platform: "facebook",
            format: createMode,
          }),
        });
        const data = await res.json();
        if (res.ok) {
          setFeedback({
            type: "success",
            text: `Đã tạo bài viết mới (${createMode === "fb_seeding" ? "Bài đăng Group FB" : createMode})!`,
          });
          setIsCreatePostModalOpen(false);
          setActiveTab("posts");
          await loadAll();
        } else {
          setFeedback({ type: "error", text: `Lỗi: ${data.error}` });
        }
      }
    } finally {
      setBusy(false);
    }
  }

  async function handlePublish(
    id: string,
    targetPlatform?: PlatformId,
    facebookPageId?: string
  ) {
    setPublishingId(`${id}:${targetPlatform || "default"}`);
    const resolvedFbPageId =
      facebookPageId || selectedFbPageByItem[id] || defaultFbPageId || undefined;
    const resolvedFbPageName = resolvedFbPageId
      ? fbPages.find((p) => p.pageId === resolvedFbPageId)?.name
      : undefined;
    const pLabel =
      targetPlatform === "tiktok"
        ? "TikTok"
        : targetPlatform === "facebook"
          ? resolvedFbPageName
            ? `FB Reels (${resolvedFbPageName})`
            : "Facebook Reels"
          : targetPlatform === "threads"
            ? "Threads"
            : targetPlatform === "shopee"
              ? "Shopee"
              : resolvedFbPageName
                ? `Facebook (${resolvedFbPageName})`
                : "kênh đã chọn";
    showToast({
      type: "info",
      text: `Đang đăng lên ${pLabel}... Vui lòng đợi vài giây!`,
      durationMs: 3500,
    });
    try {
      const res = await fetch(`/api/content/${id}/publish`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "publish",
          ...(targetPlatform ? { targetPlatform } : {}),
          ...(resolvedFbPageId ? { facebookPageId: resolvedFbPageId } : {}),
          isAigc: Boolean(aigcByVideoId[id]),
        }),
      });
      const data = await res.json().catch(() => ({}));
      const ok = Boolean(res.ok && data.result?.ok !== false && !data.error);
      showToast({
        type: ok ? "success" : "error",
        text:
          data.result?.log ||
          data.error ||
          (ok ? `Đã đăng lên ${pLabel} thành công!` : `Đăng lên ${pLabel} thất bại.`),
        durationMs: 7000,
      });
      await loadAll();
    } catch (err) {
      showToast({
        type: "error",
        text:
          err instanceof Error
            ? `Lỗi đăng lên ${pLabel}: ${err.message}`
            : `Lỗi kết nối khi đăng lên ${pLabel}.`,
      });
    } finally {
      setPublishingId(null);
    }
  }

  async function handleSaveEdit(id: string) {
    setBusy(true);
    await fetch(`/api/content/${id}/publish`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "update",
        title: editTitle,
        body: editBody,
      }),
    });
    setEditingId(null);
    setFeedback({ type: "success", text: "Đã lưu chỉnh sửa nội dung." });
    await loadAll();
    setBusy(false);
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await fetch(`/api/content/${deleteTarget.id}`, { method: "DELETE" });
      setFeedback({
        type: "success",
        text: `Đã xóa "${deleteTarget.title}" khỏi kho nội dung.`,
      });
      setDeleteTarget(null);
      await loadAll();
    } finally {
      setDeleting(false);
    }
  }

  function buildFullText(item: ContentItem, hookIdx = -1): string {
    const prefix =
      hookIdx >= 0
        ? `${GROUP_HOOK_VARIANTS[hookIdx % GROUP_HOOK_VARIANTS.length]}\n\n`
        : "";
    return [
      `${prefix}${item.title}`,
      "",
      item.body,
      item.cta ? `\n👉 ${item.cta}` : "",
      item.hashtags.length ? `\n${item.hashtags.join(" ")}` : "",
    ]
      .join("\n")
      .trim();
  }

  function handleCopy(item: ContentItem) {
    navigator.clipboard.writeText(buildFullText(item));
    setFeedback({
      type: "success",
      text: `Đã copy nội dung (${item.platform.toUpperCase()}) vào clipboard!`,
    });
  }

  async function handleCopyAndOpenGroup(item: ContentItem, group: FacebookGroup) {
    const text = buildFullText(item, groupHookIndex);
    await navigator.clipboard.writeText(text);
    window.open(group.url, "_blank", "noopener,noreferrer");

    const res = await fetch(`/api/content/${item.id}/publish`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "mark_group_posted",
        groupId: group.id,
        groupName: group.name,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      setGroupModalItem(data.content);
      setFeedback({
        type: "success",
        text: `Đã copy bài + mở Group "${group.name}"! Bạn chỉ cần Cmd+V và bấm Đăng.`,
      });
      await loadAll();
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight bg-gradient-to-r from-white via-pink-100 to-pink-400 bg-clip-text text-transparent">
            Kho nội dung
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Quản lý toàn bộ <strong>Bài viết</strong> và <strong>Video</strong> — lọc nhanh theo sản phẩm, ngày tạo, trạng thái và đăng đa nền tảng / Facebook Group.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={() => setIsCreatePostModalOpen(true)}
            disabled={products.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white/[0.05] hover:bg-pink-500/15 border border-white/10 hover:border-pink-500/40 text-zinc-100 text-xs font-semibold transition-colors disabled:opacity-50"
          >
            <Plus className="w-4 h-4 text-pink-400" />
            Tạo bài viết
          </button>
          <button
            onClick={() => {
              if (productFilter !== "all") {
                const p = productMap.get(productFilter);
                if (p) {
                  setVideoStudioProduct(p);
                  return;
                }
              }
              setIsPickVideoProductOpen(true);
            }}
            disabled={products.length === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl btn-pink-glow text-white text-xs font-semibold disabled:opacity-50"
          >
            <Film className="w-4 h-4" />
            Tạo Video AI
          </button>
        </div>
      </div>

      {/* 2 Main Tabs: Bài viết | Video */}
      <div className="flex items-center gap-2 border-b border-white/10 pb-3">
        <button
          onClick={() => setActiveTab("posts")}
          className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold transition-all ${
            activeTab === "posts"
              ? "btn-pink-glow text-white"
              : "bg-white/[0.04] text-zinc-400 hover:text-white hover:bg-white/[0.08]"
          }`}
        >
          <FileText className="w-4 h-4" />
          Bài viết
          <span className="px-2 py-0.5 rounded-full text-xs bg-black/30">
            {postCount}
          </span>
        </button>

        <button
          onClick={() => setActiveTab("videos")}
          className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold transition-all ${
            activeTab === "videos"
              ? "btn-pink-glow text-white"
              : "bg-white/[0.04] text-zinc-400 hover:text-white hover:bg-white/[0.08]"
          }`}
        >
          <Film className="w-4 h-4" />
          Video
          <span className="px-2 py-0.5 rounded-full text-xs bg-black/30">
            {videoCount}
          </span>
        </button>
      </div>

      {/* Unified Filter & Sort Bar */}
      <div className="glass-card rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
        {/* Search */}
        <div className="relative lg:col-span-3">
          <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm tiêu đề, nội dung, sản phẩm..."
            className="w-full rounded-xl bg-black/50 border border-white/10 pl-9 pr-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-pink-500/60"
          />
        </div>

        {/* Product Filter */}
        <div className="lg:col-span-3 flex items-center gap-1.5">
          <Package className="w-4 h-4 text-pink-400 shrink-0" />
          <select
            value={productFilter}
            onChange={(e) => setProductFilter(e.target.value)}
            className="w-full rounded-xl bg-black/50 border border-white/10 px-3 py-2 text-xs text-zinc-200 focus:outline-none focus:border-pink-500"
          >
            <option value="all">Tất cả sản phẩm ({products.length})</option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>

        {/* Date Filter */}
        <div className="lg:col-span-2 flex items-center gap-1.5">
          <Calendar className="w-4 h-4 text-pink-400 shrink-0" />
          <select
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value as DateFilter)}
            className="w-full rounded-xl bg-black/50 border border-white/10 px-2.5 py-2 text-xs text-zinc-200 focus:outline-none focus:border-pink-500"
          >
            <option value="all">Mọi ngày</option>
            <option value="today">Hôm nay</option>
            <option value="7d">7 ngày qua</option>
            <option value="30d">30 ngày qua</option>
          </select>
        </div>

        {/* Platform / Status */}
        <div className="lg:col-span-2 flex gap-2">
          {activeTab === "posts" && (
            <select
              value={platformFilter}
              onChange={(e) =>
                setPlatformFilter(e.target.value as "all" | PlatformId)
              }
              className="w-full rounded-xl bg-black/50 border border-white/10 px-2.5 py-2 text-xs text-zinc-200"
            >
              <option value="all">Mọi kênh</option>
              <option value="facebook">Facebook</option>
              <option value="threads">Threads</option>
              <option value="tiktok">TikTok</option>
              <option value="shopee">Shopee</option>
            </select>
          )}
          <select
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as "all" | ContentStatus)
            }
            className="w-full rounded-xl bg-black/50 border border-white/10 px-2.5 py-2 text-xs text-zinc-200"
          >
            <option value="all">Trạng thái</option>
            <option value="draft">Bản nháp</option>
            <option value="published">Đã đăng</option>
          </select>
        </div>

        {/* Sort */}
        <div className="lg:col-span-2 flex items-center gap-1.5">
          <ArrowUpDown className="w-4 h-4 text-pink-400 shrink-0" />
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortOption)}
            className="w-full rounded-xl bg-black/50 border border-white/10 px-2.5 py-2 text-xs text-zinc-200 focus:outline-none focus:border-pink-500"
          >
            <option value="newest">Mới nhất</option>
            <option value="oldest">Cũ nhất</option>
            <option value="title_asc">Tiêu đề A–Z</option>
            <option value="published_first">Đã đăng trước</option>
          </select>
        </div>
      </div>

      {/* Content Feed / Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 animate-pulse">
          {[1, 2].map((i) => (
            <div key={i} className="h-56 glass-card rounded-2xl" />
          ))}
        </div>
      ) : filteredContents.length === 0 ? (
        <div className="glass-card rounded-2xl p-12 text-center space-y-3">
          <p className="text-sm font-medium text-white">
            Chưa có {activeTab === "videos" ? "Video" : "Bài viết"} nào khớp bộ lọc.
          </p>
          <p className="text-xs text-zinc-400">
            Bấm nút{" "}
            <strong className="text-pink-400">
              {activeTab === "videos" ? "Tạo Video AI" : "Tạo bài viết"}
            </strong>{" "}
            ở góc trên phải để tạo nội dung mới!
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {filteredContents.map((item) => {
            const pMeta = PLATFORM_META.find((p) => p.id === item.platform);
            const conn = channels.find((c) => c.platform === item.platform);
            const prod = item.productId ? productMap.get(item.productId) : null;
            const isEditing = editingId === item.id;
            const groupRecords = (item.publishedPlatforms || []).filter(
              (r) => r.groupId
            );

            return (
              <div
                key={item.id}
                className="glass-card hover:border-pink-500/35 transition-all rounded-2xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  {/* Top Badges */}
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <div className="inline-flex items-center gap-1 rounded-full bg-pink-500/15 border border-pink-500/30 pl-2.5 pr-1.5 py-0.5 text-[11px] font-medium text-pink-200">
                        <Package className="w-3 h-3 shrink-0 text-pink-300" />
                        <select
                          value={item.productId || ""}
                          disabled={linkingProductId === item.id}
                          onChange={(e) =>
                            void handleLinkProduct(item, e.target.value)
                          }
                          title="Chọn hoặc đổi sản phẩm gắn với video/bài viết này"
                          className="bg-transparent text-pink-100 text-[11px] font-medium focus:outline-none max-w-[180px] truncate cursor-pointer disabled:opacity-50"
                        >
                          <option value="" className="bg-zinc-900 text-zinc-300">
                            — Chưa gắn sản phẩm —
                          </option>
                          {products.map((p) => (
                            <option
                              key={p.id}
                              value={p.id}
                              className="bg-zinc-900 text-zinc-100"
                            >
                              {p.name.slice(0, 42)}
                              {p.name.length > 42 ? "..." : ""}
                            </option>
                          ))}
                        </select>
                        {prod && (
                          <Link
                            href={`/products/${prod.id}`}
                            title="Mở trang chi tiết sản phẩm"
                            className="ml-0.5 text-pink-300 hover:text-white px-0.5"
                          >
                            ↗
                          </Link>
                        )}
                      </div>
                      {item.mediaType !== "video" && (
                        <span
                          className={`text-[11px] font-semibold uppercase px-2 py-0.5 rounded border ${pMeta?.badge}`}
                        >
                          {pMeta?.label || item.platform}
                        </span>
                      )}
                      <span
                        className={`text-[11px] font-medium px-2 py-0.5 rounded-full ${
                          item.status === "published"
                            ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                            : "bg-zinc-800 text-zinc-300"
                        }`}
                      >
                        {item.status === "published" ? "Đã đăng" : "Bản nháp"}
                      </span>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => handleCopy(item)}
                        className="p-1.5 rounded-lg bg-white/[0.04] border border-white/10 hover:border-pink-500/40 text-zinc-300 hover:text-pink-300"
                        title="Copy nội dung"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      {!isEditing && (
                        <button
                          onClick={() => {
                            setEditingId(item.id);
                            setEditTitle(item.title);
                            setEditBody(item.body);
                          }}
                          className="p-1.5 rounded-lg bg-white/[0.04] border border-white/10 hover:border-pink-500/40 text-zinc-300 hover:text-pink-300"
                          title="Chỉnh sửa"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        onClick={() => setDeleteTarget(item)}
                        className="p-1.5 rounded-lg bg-white/[0.04] border border-white/10 hover:border-rose-500/40 text-zinc-400 hover:text-rose-400"
                        title="Xóa"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Title & Date */}
                  <div>
                    {!isEditing && (
                      <h3 className="font-semibold text-base text-white">
                        {item.title}
                      </h3>
                    )}
                    <div className="text-[11px] text-zinc-500 mt-0.5">
                      Tạo lúc{" "}
                      {new Date(item.createdAt).toLocaleString("vi-VN")} ·{" "}
                      {item.format}
                    </div>
                  </div>

                  {/* Video Player (if Video tab) */}
                  {item.mediaType === "video" && item.videoUrl && (
                    <div className="flex flex-col items-center gap-2.5 bg-black/60 border border-white/10 rounded-xl p-3">
                      <video
                        src={`${item.videoUrl}#t=0.5`}
                        poster={item.thumbnailUrl || undefined}
                        preload="metadata"
                        playsInline
                        controls
                        className="max-h-[300px] rounded-xl border border-pink-500/30 bg-black"
                      />
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              const res = await fetch(item.videoUrl!);
                              if (!res.ok) throw new Error("fetch failed");
                              const blob = await res.blob();
                              const url = URL.createObjectURL(blob);
                              const a = document.createElement("a");
                              const safeName = (item.title || "vipee-video")
                                .replace(/[^a-zA-Z0-9\u00C0-\u024F\u1E00-\u1EFF_-]+/g, "-")
                                .replace(/^-+|-+$/g, "")
                                .slice(0, 60);
                              a.href = url;
                              a.download = `${safeName || "vipee-video"}.mp4`;
                              document.body.appendChild(a);
                              a.click();
                              a.remove();
                              setTimeout(() => URL.revokeObjectURL(url), 5000);
                            } catch {
                              window.open(item.videoUrl!, "_blank", "noopener,noreferrer");
                            }
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.08] hover:bg-pink-500/25 border border-white/15 hover:border-pink-500/40 text-xs font-medium text-zinc-100 transition-colors"
                        >
                          <Download className="w-3.5 h-3.5 text-pink-400" />
                          Tải MP4 về máy
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Published Status Strip (Always visible for Video items) */}
                  {item.mediaType === "video" && (
                    <div className="rounded-xl bg-white/[0.03] border border-white/[0.08] p-3 space-y-2">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-zinc-200">
                          Trạng thái đã đăng các nền tảng
                        </span>
                        <span className="text-zinc-500">
                          Bấm để đánh dấu thủ công
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {PLATFORM_META.map((pm) => {
                          const rec = (item.publishedPlatforms || []).find(
                            (r) => r.platform === pm.id && !r.groupId
                          );
                          const toggling =
                            togglingPlatformKey === `${item.id}:${pm.id}`;
                          return (
                            <button
                              key={pm.id}
                              type="button"
                              disabled={toggling}
                              onClick={() =>
                                void handleTogglePublishedPlatform(item, pm.id)
                              }
                              title={
                                rec
                                  ? `${pm.label}: Đã đăng lúc ${new Date(rec.publishedAt).toLocaleString("vi-VN")} (Bấm để bỏ đánh dấu)`
                                  : `${pm.label}: Chưa đăng (Bấm để đánh dấu đã đăng tay)`
                              }
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium border transition-all disabled:opacity-50 ${
                                rec
                                  ? "bg-emerald-500/15 border-emerald-400/40 text-emerald-200"
                                  : "bg-black/35 border-white/10 text-zinc-500 hover:text-zinc-300 hover:border-white/25"
                              }`}
                            >
                              {toggling ? (
                                <Loader2 className="w-3 h-3 animate-spin text-pink-300" />
                              ) : (
                                <span
                                  className={`w-1.5 h-1.5 rounded-full ${
                                    rec
                                      ? "bg-emerald-400 shadow-[0_0_6px_#34d399]"
                                      : "bg-zinc-600"
                                  }`}
                                />
                              )}
                              <span>{pm.label}</span>
                              {rec && (
                                <span className="text-[10px] text-emerald-300/80">
                                  ·{" "}
                                  {new Date(rec.publishedAt).toLocaleDateString(
                                    "vi-VN",
                                    { day: "2-digit", month: "2-digit" }
                                  )}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Multi Affiliate Links Box (TikTok Shop + Shopee) */}
                  {item.mediaType === "video" && (() => {
                    const customLinks = item.affiliateLinks || [];
                    const productUrl = prod?.affiliateUrl || prod?.productUrl || "";
                    const hasProductUrlInCustom = customLinks.some(
                      (l) => l.url === productUrl
                    );
                    return (
                      <div className="rounded-xl bg-white/[0.03] border border-white/[0.08] p-3 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-zinc-200">
                            <Link2 className="w-3.5 h-3.5 text-pink-400" />
                            Link bán hàng (TikTok Shop / Shopee)
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setAddingLinkForId(
                                addingLinkForId === item.id ? null : item.id
                              );
                              setNewLinkPlatform("shopee");
                              setNewLinkLabel("");
                              setNewLinkUrl("");
                            }}
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-pink-300 hover:text-pink-200"
                          >
                            <Plus className="w-3 h-3" />
                            Thêm link
                          </button>
                        </div>

                        <div className="space-y-1.5">
                          {productUrl && !hasProductUrlInCustom && (
                            <div className="flex items-center justify-between gap-2 rounded-lg bg-black/40 border border-white/10 px-2.5 py-1.5 text-[11px]">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span className="shrink-0 px-1.5 py-0.5 rounded bg-pink-500/20 text-pink-200 border border-pink-400/30 text-[10px] font-semibold">
                                  {productUrl.toLowerCase().includes("shopee")
                                    ? "Shopee"
                                    : "TikTok Shop"}
                                </span>
                                <span className="text-zinc-300 truncate">
                                  {prod?.name || productUrl}
                                </span>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => {
                                    navigator.clipboard.writeText(productUrl);
                                    setFeedback({
                                      type: "success",
                                      text: "Đã copy link sản phẩm!",
                                    });
                                  }}
                                  className="p-1 rounded hover:bg-white/10 text-zinc-400 hover:text-white"
                                  title="Copy link"
                                >
                                  <Copy className="w-3 h-3" />
                                </button>
                                <a
                                  href={productUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="p-1 rounded hover:bg-white/10 text-zinc-400 hover:text-white"
                                  title="Mở link"
                                >
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              </div>
                            </div>
                          )}

                          {customLinks.map((lnk) => (
                            <div
                              key={lnk.id}
                              className="flex items-center justify-between gap-2 rounded-lg bg-black/40 border border-white/10 px-2.5 py-1.5 text-[11px]"
                            >
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span
                                  className={`shrink-0 px-1.5 py-0.5 rounded border text-[10px] font-semibold ${
                                    lnk.platform === "shopee"
                                      ? "bg-orange-500/20 text-orange-200 border-orange-400/35"
                                      : lnk.platform === "tiktokshop"
                                        ? "bg-pink-500/20 text-pink-200 border-pink-400/35"
                                        : "bg-zinc-700/40 text-zinc-200 border-zinc-500/35"
                                  }`}
                                >
                                  {lnk.platform === "shopee"
                                    ? "Shopee"
                                    : lnk.platform === "tiktokshop"
                                      ? "TikTok Shop"
                                      : "Link"}
                                </span>
                                <span className="text-zinc-200 truncate">
                                  {lnk.label || lnk.url}
                                </span>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => {
                                    navigator.clipboard.writeText(lnk.url);
                                    setFeedback({
                                      type: "success",
                                      text: `Đã copy link ${lnk.platform === "shopee" ? "Shopee" : "TikTok Shop"}!`,
                                    });
                                  }}
                                  className="p-1 rounded hover:bg-white/10 text-zinc-400 hover:text-white"
                                  title="Copy link"
                                >
                                  <Copy className="w-3 h-3" />
                                </button>
                                <a
                                  href={lnk.url}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="p-1 rounded hover:bg-white/10 text-zinc-400 hover:text-white"
                                  title="Mở link"
                                >
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                                <button
                                  type="button"
                                  disabled={savingLinkId === item.id}
                                  onClick={() =>
                                    void handleRemoveAffiliateLink(item, lnk.id)
                                  }
                                  className="p-1 rounded hover:bg-rose-500/20 text-zinc-500 hover:text-rose-400"
                                  title="Xóa link"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </div>
                            </div>
                          ))}

                          {!productUrl && customLinks.length === 0 && addingLinkForId !== item.id && (
                            <div className="text-[11px] text-zinc-500">
                              Chưa có link sản phẩm. Bấm <strong>+ Thêm link</strong> để dán link Shopee / TikTok Shop.
                            </div>
                          )}
                        </div>

                        {addingLinkForId === item.id && (
                          <div className="pt-2 border-t border-white/10 space-y-2">
                            <div className="flex gap-1.5">
                              <select
                                value={newLinkPlatform}
                                onChange={(e) =>
                                  setNewLinkPlatform(
                                    e.target.value as "shopee" | "tiktokshop" | "other"
                                  )
                                }
                                className="rounded-lg bg-black/60 border border-white/15 px-2 py-1.5 text-[11px] text-zinc-100"
                              >
                                <option value="shopee">Shopee</option>
                                <option value="tiktokshop">TikTok Shop</option>
                                <option value="other">Link khác</option>
                              </select>
                              <input
                                value={newLinkLabel}
                                onChange={(e) => setNewLinkLabel(e.target.value)}
                                placeholder="Tên ngắn (tùy chọn, VD: Bản to)"
                                className="flex-1 rounded-lg bg-black/60 border border-white/15 px-2.5 py-1.5 text-[11px] text-white placeholder:text-zinc-500"
                              />
                            </div>
                            <div className="flex gap-1.5">
                              <input
                                value={newLinkUrl}
                                onChange={(e) => setNewLinkUrl(e.target.value)}
                                placeholder="Dán link Shopee hoặc TikTok Shop vào đây..."
                                className="flex-1 rounded-lg bg-black/60 border border-pink-500/35 px-2.5 py-1.5 text-[11px] text-white placeholder:text-zinc-500"
                              />
                              <button
                                type="button"
                                disabled={!newLinkUrl.trim() || savingLinkId === item.id}
                                onClick={() => void handleAddAffiliateLink(item)}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg btn-pink-glow text-white text-[11px] font-semibold disabled:opacity-50"
                              >
                                {savingLinkId === item.id && (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                )}
                                {savingLinkId === item.id ? "Đang lưu..." : "Lưu"}
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {/* Body / Inline Editor */}
                  {isEditing ? (
                    <div className="space-y-2.5">
                      <input
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        className="w-full rounded-xl bg-black/60 border border-pink-500/40 px-3 py-2 text-sm text-white"
                      />
                      <textarea
                        rows={5}
                        value={editBody}
                        onChange={(e) => setEditBody(e.target.value)}
                        className="w-full rounded-xl bg-black/60 border border-pink-500/40 px-3 py-2 text-xs text-zinc-200 leading-relaxed"
                      />
                      <div className="flex gap-2">
                        <button
                          onClick={() => handleSaveEdit(item.id)}
                          disabled={busy}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg btn-pink-glow text-white text-xs font-semibold"
                        >
                          <Save className="w-3.5 h-3.5" />
                          Lưu
                        </button>
                        <button
                          onClick={() => setEditingId(null)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white/[0.05] border border-white/10 text-zinc-300 text-xs"
                        >
                          <X className="w-3.5 h-3.5" />
                          Hủy
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="whitespace-pre-wrap text-xs text-zinc-200 bg-black/45 border border-white/[0.07] rounded-xl p-3.5 leading-relaxed max-h-48 overflow-y-auto">
                      {item.body}
                      {item.cta && `\n\n👉 ${item.cta}`}
                      {item.hashtags.length > 0 &&
                        `\n\n${item.hashtags.join(" ")}`}
                    </div>
                  )}
                </div>

                {/* Bottom Actions */}
                <div className="space-y-2.5 pt-3 border-t border-white/[0.07]">
                  {item.mediaType === "video" ? (
                    <div className="space-y-2">
                      <div className="text-[11px] font-semibold text-pink-200 flex justify-between">
                        <span>Đăng Video lên nền tảng bất kỳ:</span>
                        <span className="text-zinc-400 font-normal">
                          {(item.publishedPlatforms || []).filter((r) => !r.groupId).length}/4 kênh
                        </span>
                      </div>
                      <label className="inline-flex items-center gap-2 text-[11px] text-zinc-400 hover:text-zinc-200 select-none">
                        <input
                          type="checkbox"
                          checked={Boolean(aigcByVideoId[item.id])}
                          onChange={(e) =>
                            setAigcByVideoId((prev) => ({
                              ...prev,
                              [item.id]: e.target.checked,
                            }))
                          }
                          className="rounded border-white/20 bg-black/60 accent-pink-500"
                        />
                        <span>Gắn nhãn &ldquo;Nội dung do AI tạo&rdquo; khi đăng TikTok</span>
                      </label>
                      {fbPages.length > 0 && (
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[11px] text-zinc-400">
                            Fanpage FB:
                          </span>
                          <select
                            value={selectedFbPageByItem[item.id] || defaultFbPageId}
                            onChange={(e) =>
                              setSelectedFbPageByItem((prev) => ({
                                ...prev,
                                [item.id]: e.target.value,
                              }))
                            }
                            className="rounded-lg bg-black/60 border border-blue-500/35 px-2.5 py-1 text-[11px] text-blue-200 focus:outline-none focus:border-blue-400"
                          >
                            {fbPages.map((p) => (
                              <option key={p.pageId} value={p.pageId}>
                                {p.name}
                              </option>
                            ))}
                          </select>
                          {(item.publishedPlatforms || [])
                            .filter((r) => r.platform === "facebook" && !r.groupId && r.pageName)
                            .map((r) => (
                              <span
                                key={`${r.pageId || r.pageName}`}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-[10px] text-emerald-300"
                              >
                                <CheckCircle2 className="w-2.5 h-2.5" />
                                {r.pageName}
                              </span>
                            ))}
                        </div>
                      )}
                      <div className="flex flex-wrap gap-1.5">
                        {PLATFORM_META.map((pm) => {
                          const currentFbPageId =
                            selectedFbPageByItem[item.id] || defaultFbPageId;
                          const published = item.publishedPlatforms?.some((r) => {
                            if (r.groupId || r.platform !== pm.id) return false;
                            if (pm.id === "facebook" && currentFbPageId && r.pageId) {
                              return r.pageId === currentFbPageId;
                            }
                            return true;
                          });
                          const isPub = publishingId === `${item.id}:${pm.id}`;
                          return (
                            <button
                              key={pm.id}
                              onClick={() =>
                                handlePublish(
                                  item.id,
                                  pm.id,
                                  pm.id === "facebook" ? currentFbPageId : undefined
                                )
                              }
                              disabled={isPub}
                              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-medium border transition-all disabled:opacity-50 ${
                                published
                                  ? "bg-emerald-500/15 border-emerald-500/35 text-emerald-300"
                                  : "bg-white/[0.04] hover:bg-pink-500/20 border-white/10 hover:border-pink-500/40 text-zinc-200"
                              }`}
                            >
                              {isPub ? (
                                <Loader2 className="w-3 h-3 animate-spin text-pink-300" />
                              ) : published ? (
                                <CheckCircle2 className="w-3 h-3" />
                              ) : (
                                <Send className="w-3 h-3 text-pink-400" />
                              )}
                              {isPub
                                ? "Đang đăng..."
                                : pm.id === "facebook"
                                  ? "FB Reels"
                                  : pm.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Link
                        href={`/groups?contentId=${encodeURIComponent(item.id)}`}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-pink-500/15 hover:bg-pink-500/25 border border-pink-500/35 text-pink-200 text-xs font-medium transition-colors"
                      >
                        <Users className="w-3.5 h-3.5" />
                        Đăng Group FB ({groupRecords.length}/{fbGroups.length})
                      </Link>

                      <div className="flex flex-wrap items-center gap-2">
                        {item.platform === "facebook" && fbPages.length > 1 && (
                          <select
                            value={selectedFbPageByItem[item.id] || defaultFbPageId}
                            onChange={(e) =>
                              setSelectedFbPageByItem((prev) => ({
                                ...prev,
                                [item.id]: e.target.value,
                              }))
                            }
                            className="rounded-lg bg-black/60 border border-blue-500/35 px-2.5 py-1.5 text-xs text-blue-200 focus:outline-none focus:border-blue-400"
                          >
                            {fbPages.map((p) => (
                              <option key={p.pageId} value={p.pageId}>
                                {p.name}
                              </option>
                            ))}
                          </select>
                        )}
                        <button
                          onClick={() =>
                            handlePublish(
                              item.id,
                              undefined,
                              item.platform === "facebook"
                                ? selectedFbPageByItem[item.id] || defaultFbPageId
                                : undefined
                            )
                          }
                          disabled={publishingId === `${item.id}:default`}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg btn-pink-glow text-white text-xs font-semibold disabled:opacity-50"
                        >
                          <Send className="w-3.5 h-3.5" />
                          {publishingId === `${item.id}:default`
                            ? "Đang đăng..."
                            : `Đăng ${pMeta?.label}`}
                        </button>
                      </div>
                    </div>
                  )}

                  {item.publishLog && (
                    <div className="text-[11px] text-zinc-400 font-mono bg-black/40 border border-white/[0.06] px-2.5 py-1.5 rounded-lg truncate">
                      {item.publishLog}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal: Tạo bài viết mới */}
      {isCreatePostModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md"
          onClick={() => setIsCreatePostModalOpen(false)}
        >
          <form
            onSubmit={handleCreatePost}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md glass-card-pink rounded-2xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-white">
                Tạo bài viết AI mới
              </h2>
              <button
                type="button"
                onClick={() => setIsCreatePostModalOpen(false)}
                className="p-1.5 rounded-lg bg-white/[0.05] text-zinc-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                Chọn sản phẩm
              </label>
              <select
                value={createProductId}
                onChange={(e) => setCreateProductId(e.target.value)}
                className="w-full rounded-xl bg-black/60 border border-white/10 px-3 py-2.5 text-sm text-white"
              >
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                Loại bài viết
              </label>
              <div className="space-y-2">
                {[
                  {
                    id: "fb_seeding" as const,
                    label: "Bài Seeding đăng Group Facebook",
                    desc: "Tự nhiên, ít mùi quảng cáo để Admin Group dễ duyệt.",
                  },
                  {
                    id: "fb_sales_post" as const,
                    label: "Bài bán hàng Facebook Page",
                    desc: "Nêu rõ giá, USP, chính sách ship & CTA inbox.",
                  },
                  {
                    id: "fb_storytelling" as const,
                    label: "Bài Review / Storytelling",
                    desc: "Kể trải nghiệm thực tế tạo niềm tin.",
                  },
                  {
                    id: "batch_4" as const,
                    label: "Sinh đồng loạt 4 kênh (FB + Threads + TikTok + Shopee)",
                    desc: "Tạo nhanh 4 bài tối ưu cho 4 nền tảng.",
                  },
                ].map((opt) => (
                  <label
                    key={opt.id}
                    className={`block p-3 rounded-xl border cursor-pointer text-xs ${
                      createMode === opt.id
                        ? "border-pink-500/60 bg-pink-500/15"
                        : "border-white/10 bg-black/40"
                    }`}
                  >
                    <div className="flex items-center gap-2 font-semibold text-white">
                      <input
                        type="radio"
                        checked={createMode === opt.id}
                        onChange={() => setCreateMode(opt.id)}
                        className="accent-pink-500"
                      />
                      {opt.label}
                    </div>
                    <p className="text-zinc-400 mt-1 pl-5">{opt.desc}</p>
                  </label>
                ))}
              </div>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl btn-pink-glow text-white text-sm font-semibold disabled:opacity-50"
            >
              <Sparkles className="w-4 h-4" />
              {busy ? "AI đang viết..." : "Tạo ngay"}
            </button>
          </form>
        </div>
      )}

      {/* Modal: Chọn sản phẩm để mở Video Studio */}
      {isPickVideoProductOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md"
          onClick={() => setIsPickVideoProductOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md glass-card-pink rounded-2xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-white">
                Chọn sản phẩm để tạo Video AI
              </h2>
              <button
                onClick={() => setIsPickVideoProductOpen(false)}
                className="p-1.5 rounded-lg bg-white/[0.05] text-zinc-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2 max-h-72 overflow-y-auto">
              {products.map((p) => (
                <button
                  key={p.id}
                  onClick={() => {
                    setIsPickVideoProductOpen(false);
                    setVideoStudioProduct(p);
                  }}
                  className="w-full text-left p-3 rounded-xl bg-black/50 hover:bg-pink-500/15 border border-white/10 hover:border-pink-500/40 transition-colors"
                >
                  <div className="font-semibold text-xs text-white">{p.name}</div>
                  <div className="text-[11px] text-zinc-400 mt-0.5">
                    {p.category} · {p.price.toLocaleString("vi-VN")}đ
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Modal: 1-Click Facebook Group Poster */}
      {groupModalItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md"
          onClick={() => setGroupModalItem(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl glass-card-pink rounded-2xl overflow-hidden shadow-2xl max-h-[85vh] flex flex-col"
          >
            <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-white flex items-center gap-2">
                  <Users className="w-4 h-4 text-pink-400" />
                  Đăng nhanh vào Facebook Group (1-Click Copy & Mở)
                </h2>
                <p className="text-[11px] text-zinc-400 mt-0.5">
                  Bấm trên từng Group để tự động Copy bài, mở tab Group và đánh dấu lịch sử chống trùng lặp.
                </p>
              </div>
              <button
                onClick={() => setGroupModalItem(null)}
                className="p-1.5 rounded-lg bg-white/[0.05] text-zinc-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 grid grid-cols-1 md:grid-cols-12 gap-5 overflow-y-auto">
              {/* Left: Group list */}
              <div className="md:col-span-7 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-zinc-200">
                    Danh sách Group ({fbGroups.length})
                  </span>
                  <Link
                    href="/connections"
                    className="text-pink-300 hover:underline text-[11px]"
                  >
                    + Quản lý danh sách Group
                  </Link>
                </div>

                {fbGroups.length === 0 ? (
                  <div className="rounded-xl bg-black/45 border border-white/10 p-6 text-center space-y-2">
                    <p className="text-xs text-zinc-400">
                      Bạn chưa thêm Facebook Group nào.
                    </p>
                    <Link
                      href="/connections"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg btn-pink-glow text-white text-xs font-semibold"
                    >
                      Đi tới Kết nối kênh để thêm Group
                    </Link>
                  </div>
                ) : (
                  fbGroups.map((g) => {
                    const posted = groupModalItem.publishedPlatforms?.find(
                      (r) => r.groupId === g.id
                    );
                    return (
                      <div
                        key={g.id}
                        className="p-3.5 rounded-xl bg-black/50 border border-white/10 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-xs text-white truncate">
                            {g.name}
                          </div>
                          <div className="text-[11px] mt-0.5">
                            {posted ? (
                              <span className="text-emerald-300 inline-flex items-center gap-1">
                                <CheckCircle2 className="w-3 h-3" />
                                Đã đăng lúc{" "}
                                {new Date(posted.publishedAt).toLocaleTimeString(
                                  "vi-VN"
                                )}
                              </span>
                            ) : (
                              <span className="text-zinc-500">Chưa đăng bài này</span>
                            )}
                          </div>
                        </div>

                        <button
                          onClick={() =>
                            handleCopyAndOpenGroup(groupModalItem, g)
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg btn-pink-glow text-white text-[11px] font-semibold shrink-0"
                        >
                          <ExternalLink className="w-3 h-3" />
                          Copy & Mở
                        </button>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Right: Preview + Anti-spam hook spinner */}
              <div className="md:col-span-5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-zinc-200">
                    Nội dung sẽ copy
                  </span>
                  <button
                    onClick={() =>
                      setGroupHookIndex((i) => (i + 1) % GROUP_HOOK_VARIANTS.length)
                    }
                    className="inline-flex items-center gap-1 text-[11px] text-pink-300 hover:text-pink-200"
                  >
                    <RefreshCw className="w-3 h-3" />
                    Đổi câu mở đầu
                  </button>
                </div>
                <div className="whitespace-pre-wrap text-xs text-zinc-200 bg-black/60 border border-white/10 rounded-xl p-3.5 max-h-72 overflow-y-auto leading-relaxed">
                  {buildFullText(groupModalItem, groupHookIndex)}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Delete Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md"
          onClick={() => !deleting && setDeleteTarget(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md glass-card rounded-2xl border border-rose-500/35 p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-rose-500/15 border border-rose-500/35 text-rose-400 flex items-center justify-center shrink-0">
                  <Trash2 className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-white">
                    Xác nhận xóa nội dung?
                  </h2>
                  <p className="text-[11px] text-zinc-400 mt-0.5">
                    Hành động này không thể hoàn tác.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="p-1.5 rounded-lg bg-white/[0.05] text-zinc-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-xl bg-black/50 border border-white/10 p-3 text-xs text-zinc-300">
              <div className="font-semibold text-white line-clamp-2">
                {deleteTarget.title}
              </div>
              <div className="text-[11px] text-zinc-500 mt-1">
                {deleteTarget.mediaType === "video" ? "Video AI" : "Bài viết"} ·{" "}
                {deleteTarget.platform.toUpperCase()}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-xl bg-white/[0.05] hover:bg-white/10 border border-white/10 text-zinc-300 text-xs font-medium"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold shadow-lg shadow-rose-600/25 disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {deleting ? "Đang xóa..." : "Xóa vĩnh viễn"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Video Studio Modal */}
      {videoStudioProduct && (
        <VideoStudioModal
          product={videoStudioProduct}
          onClose={() => setVideoStudioProduct(null)}
          onSaved={() => {
            setActiveTab("videos");
            loadAll();
          }}
        />
      )}
    </div>
  );
}

export default function ContentLibraryPage() {
  return (
    <Suspense
      fallback={
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 animate-pulse">
          <div className="h-56 glass-card rounded-2xl" />
          <div className="h-56 glass-card rounded-2xl" />
        </div>
      }
    >
      <ContentLibraryInner />
    </Suspense>
  );
}

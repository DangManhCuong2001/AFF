"use client";

import { useEffect, useState } from "react";
import {
  CheckCircle2,
  ExternalLink,
  Loader2,
  Plug,
  Plus,
  RefreshCw,
  Save,
  ShieldCheck,
  Trash2,
  Users,
  XCircle,
} from "lucide-react";
import type {
  ChannelConnection,
  ChannelMode,
  FacebookGroup,
  FacebookPageAccount,
  PlatformId,
} from "@/types/domain";

interface PlatformFormState {
  mode: ChannelMode;
  accountName: string;
  pageId: string;
  accessToken: string;
  adAccountId: string;
  verifyToken: string;
}

interface TestStatus {
  ok: boolean;
  message: string;
  checkedAt: string;
}

const PLATFORM_CARDS: {
  id: PlatformId;
  name: string;
  subtitle: string;
  accent: string;
  idLabel: string;
  idPlaceholder: string;
  tokenLabel: string;
  tokenPlaceholder: string;
  extraLabel?: string;
  extraPlaceholder?: string;
  docsUrl: string;
}[] = [
  {
    id: "facebook",
    name: "Facebook",
    subtitle: "Đăng bài, Ảnh, Reels, Chatbot Messenger & Ads",
    accent: "from-blue-500/20 to-indigo-500/10 border-blue-500/30",
    idLabel: "Facebook Page ID (tự điền khi kiểm tra)",
    idPlaceholder: "VD: 109876543210987",
    tokenLabel: "Page Access Token",
    tokenPlaceholder: "EAA...",
    extraLabel: "Ad Account ID (tùy chọn)",
    extraPlaceholder: "act_123456789",
    docsUrl: "https://developers.facebook.com/tools/explorer/",
  },
  {
    id: "tiktok",
    name: "TikTok / TikTok Shop",
    subtitle: "OAuth Login Kit & Đăng Video Content Posting API",
    accent: "from-pink-500/20 to-fuchsia-500/10 border-pink-500/30",
    idLabel: "TikTok Open ID / Shop ID",
    idPlaceholder: "Tự điền sau khi login OAuth",
    tokenLabel: "Refresh Token (tùy chọn khi chạy local)",
    tokenPlaceholder: "rft....",
    docsUrl: "https://developers.tiktok.com/",
  },
  {
    id: "threads",
    name: "Threads",
    subtitle: "Đăng bài text, ảnh & video qua Meta Threads API",
    accent: "from-zinc-500/20 to-zinc-800/30 border-zinc-600/40",
    idLabel: "Threads User ID (tự điền khi kiểm tra)",
    idPlaceholder: "VD: 263918273645",
    tokenLabel: "Threads Access Token",
    tokenPlaceholder: "THAA...",
    docsUrl: "https://developers.facebook.com/docs/threads",
  },
  {
    id: "shopee",
    name: "Shopee",
    subtitle: "Đồng bộ sản phẩm, Shopee Feed & đơn hàng Open Platform",
    accent: "from-orange-500/20 to-amber-500/10 border-orange-500/30",
    idLabel: "Shopee Shop ID",
    idPlaceholder: "VD: 84920194",
    tokenLabel: "Shopee Access Token",
    tokenPlaceholder: "shp_...",
    extraLabel: "Partner ID",
    extraPlaceholder: "VD: 2004819",
    docsUrl: "https://open.shopee.com/",
  },
];

function defaultForm(platform: PlatformId): PlatformFormState {
  return {
    mode: "live",
    accountName: "",
    pageId: "",
    accessToken: "",
    adAccountId: "",
    verifyToken: platform === "facebook" ? "automkt_verify_token" : "",
  };
}

export default function ConnectionsPage() {
  const [forms, setForms] = useState<Record<PlatformId, PlatformFormState>>({
    facebook: defaultForm("facebook"),
    tiktok: defaultForm("tiktok"),
    threads: defaultForm("threads"),
    shopee: defaultForm("shopee"),
  });
  const [testResults, setTestResults] = useState<
    Partial<Record<PlatformId, TestStatus>>
  >({});
  const [tiktokOAuth, setTiktokOAuth] = useState<{
    connected: boolean;
    openId?: string | null;
    scope?: string | null;
  }>({ connected: false });
  const [tiktokAccounts, setTiktokAccounts] = useState<
    {
      openId: string;
      displayName: string;
      username?: string | null;
      avatarUrl?: string | null;
    }[]
  >([]);
  const [busyPlatform, setBusyPlatform] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<string | null>(null);

  // Facebook Multi-Fanpage state
  const [fbPages, setFbPages] = useState<FacebookPageAccount[]>([]);
  const [newPageToken, setNewPageToken] = useState("");
  const [addingPage, setAddingPage] = useState(false);

  // Facebook Target Groups state
  const [fbGroups, setFbGroups] = useState<FacebookGroup[]>([]);
  const [groupName, setGroupName] = useState("");
  const [groupUrl, setGroupUrl] = useState("");
  const [groupCategory, setGroupCategory] = useState("");
  const [savingGroups, setSavingGroups] = useState(false);

  async function loadConnections() {
    setLoading(true);
    try {
      const res = await fetch("/api/connections");
      const data = await res.json();
      const nextForms: Record<PlatformId, PlatformFormState> = {
        facebook: defaultForm("facebook"),
        tiktok: defaultForm("tiktok"),
        threads: defaultForm("threads"),
        shopee: defaultForm("shopee"),
      };

      for (const ch of (data.channels || []) as ChannelConnection[]) {
        if (ch.platform === "facebook") {
          setFbGroups(ch.credentials?.groups || []);
          const savedPages = Array.isArray(ch.credentials?.pages)
            ? ch.credentials.pages.filter((p) => p?.pageId && p?.accessToken)
            : [];
          if (savedPages.length > 0) {
            setFbPages(savedPages);
          } else if (ch.credentials?.pageId && ch.credentials?.accessToken) {
            setFbPages([
              {
                pageId: ch.credentials.pageId,
                name: ch.accountName || `Page ${ch.credentials.pageId}`,
                accessToken: ch.credentials.accessToken,
              },
            ]);
          } else {
            setFbPages([]);
          }
        }
        nextForms[ch.platform] = {
          mode: ch.mode,
          accountName: ch.accountName,
          pageId: ch.credentials?.pageId || "",
          accessToken: ch.credentials?.accessToken || "",
          adAccountId: ch.credentials?.adAccountId || "",
          verifyToken:
            ch.credentials?.verifyToken ||
            (ch.platform === "facebook" ? "automkt_verify_token" : ""),
        };
      }

      setForms(nextForms);
      setTiktokOAuth(data.tiktokOAuth || { connected: false });
      try {
        const ttRes = await fetch("/api/tiktok/accounts");
        if (ttRes.ok) {
          const ttData = await ttRes.json();
          if (Array.isArray(ttData.accounts)) {
            setTiktokAccounts(ttData.accounts);
          }
        }
      } catch {
        // ignore
      }
    } catch {
      setToast("Không tải được danh sách kết nối, hãy thử tải lại trang.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadConnections();
  }, []);

  function updateField(
    platform: PlatformId,
    patch: Partial<PlatformFormState>
  ) {
    setForms((prev) => ({
      ...prev,
      [platform]: { ...prev[platform], ...patch },
    }));
  }

  async function handleSave(platform: PlatformId) {
    setBusyPlatform(`save:${platform}`);
    setToast(null);
    try {
      const f = forms[platform];
      const res = await fetch("/api/connections", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ platform, ...f }),
      });
      if (res.ok) {
        setToast(`Đã lưu cấu hình kết nối cho ${platform.toUpperCase()}!`);
      }
    } finally {
      setBusyPlatform(null);
    }
  }

  async function handleTest(platform: PlatformId) {
    setBusyPlatform(`test:${platform}`);
    try {
      const f = forms[platform];
      const res = await fetch("/api/connections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ platform, ...f }),
      });
      const data = await res.json();
      setTestResults((prev) => ({
        ...prev,
        [platform]: {
          ok: Boolean(data.ok),
          message: data.message || "Không xác định",
          checkedAt: new Date().toLocaleTimeString("vi-VN"),
        },
      }));

      // Auto-fill detected ID, name & resolved Page Access Token if returned by Graph/Threads API
      if (data.ok && (data.accountId || data.accountName || data.resolvedPageToken)) {
        updateField(platform, {
          ...(data.accountId ? { pageId: data.accountId } : {}),
          ...(data.accountName ? { accountName: data.accountName } : {}),
          ...(data.resolvedPageToken
            ? { accessToken: data.resolvedPageToken }
            : {}),
          mode: "live",
        });
      }
      if (platform === "facebook" && Array.isArray(data.pages)) {
        setFbPages(data.pages);
      }
    } finally {
      setBusyPlatform(null);
    }
  }

  async function handleAddFbPage() {
    const token = newPageToken.trim();
    if (!token) return;
    setAddingPage(true);
    setToast(null);
    try {
      const res = await fetch("/api/connections", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "add_fb_page", accessToken: token }),
      });
      const data = await res.json();
      if (!res.ok) {
        setTestResults((prev) => ({
          ...prev,
          facebook: {
            ok: false,
            message: data.error || "Không thể thêm Fanpage.",
            checkedAt: new Date().toLocaleTimeString("vi-VN"),
          },
        }));
        return;
      }
      if (Array.isArray(data.pages)) setFbPages(data.pages);
      if (data.channel) {
        updateField("facebook", {
          accountName: data.channel.accountName || "",
          pageId: data.channel.credentials?.pageId || "",
          accessToken: data.channel.credentials?.accessToken || "",
          mode: "live",
        });
      }
      setNewPageToken("");
      setToast(data.message || "Đã thêm Fanpage mới thành công!");
    } finally {
      setAddingPage(false);
    }
  }

  async function handleSetDefaultFbPage(pageId: string) {
    setBusyPlatform(`fb-default:${pageId}`);
    try {
      const res = await fetch("/api/connections", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "set_default_fb_page", pageId }),
      });
      const data = await res.json();
      if (res.ok && data.channel) {
        if (Array.isArray(data.pages)) setFbPages(data.pages);
        updateField("facebook", {
          accountName: data.channel.accountName || "",
          pageId: data.channel.credentials?.pageId || "",
          accessToken: data.channel.credentials?.accessToken || "",
          mode: "live",
        });
        setToast(data.message || "Đã đổi Fanpage mặc định!");
      }
    } finally {
      setBusyPlatform(null);
    }
  }

  async function handleDeleteFbPage(pageId: string) {
    setBusyPlatform(`fb-del:${pageId}`);
    try {
      const res = await fetch("/api/connections", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete_fb_page", pageId }),
      });
      const data = await res.json();
      if (res.ok && data.channel) {
        if (Array.isArray(data.pages)) setFbPages(data.pages);
        updateField("facebook", {
          accountName: data.channel.accountName || "",
          pageId: data.channel.credentials?.pageId || "",
          accessToken: data.channel.credentials?.accessToken || "",
        });
        setToast("Đã xóa Fanpage khỏi danh sách.");
      }
    } finally {
      setBusyPlatform(null);
    }
  }

  async function handleAddGroup(e: React.FormEvent) {
    e.preventDefault();
    if (!groupName.trim() || !groupUrl.trim()) return;
    const next: FacebookGroup[] = [
      ...fbGroups,
      {
        id: `grp-${Date.now()}`,
        name: groupName.trim(),
        url: groupUrl.trim(),
        category: groupCategory.trim() || undefined,
      },
    ];
    setSavingGroups(true);
    const res = await fetch("/api/connections", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "save_fb_groups", groups: next }),
    });
    if (res.ok) {
      setFbGroups(next);
      setGroupName("");
      setGroupUrl("");
      setGroupCategory("");
      setToast("Đã thêm Facebook Group vào danh sách mục tiêu!");
    }
    setSavingGroups(false);
  }

  async function handleDeleteGroup(id: string) {
    const next = fbGroups.filter((g) => g.id !== id);
    setSavingGroups(true);
    const res = await fetch("/api/connections", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "save_fb_groups", groups: next }),
    });
    if (res.ok) {
      setFbGroups(next);
      setToast("Đã xóa Facebook Group khỏi danh sách.");
    }
    setSavingGroups(false);
  }

  async function handleTestAll() {
    for (const p of ["facebook", "tiktok", "threads", "shopee"] as PlatformId[]) {
      await handleTest(p);
    }
  }

  const connectedCount = (
    ["facebook", "tiktok", "threads", "shopee"] as PlatformId[]
  ).filter((p) => {
    if (p === "tiktok") {
      return tiktokOAuth.connected || Boolean(forms.tiktok.accessToken.trim());
    }
    return Boolean(forms[p].accessToken.trim());
  }).length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight bg-gradient-to-r from-white via-pink-100 to-pink-400 bg-clip-text text-transparent">
            Kết nối & Kiểm tra các nền tảng
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Quản lý tập trung kết nối trực tiếp của <strong>Marketall</strong> tới Facebook, TikTok, Threads và Shopee.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="glass-card px-3.5 py-2 rounded-xl text-xs text-zinc-300">
            Đã kết nối: <strong className="text-pink-400">{connectedCount}/4 kênh</strong>
          </div>
          <button
            onClick={handleTestAll}
            disabled={Boolean(busyPlatform)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl btn-pink-glow text-white text-xs font-semibold disabled:opacity-50"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${busyPlatform?.startsWith("test:") ? "animate-spin" : ""}`}
            />
            Kiểm tra tất cả kết nối
          </button>
        </div>
      </div>

      {toast && (
        <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/30 px-4 py-3 text-xs text-emerald-300 inline-flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          {toast}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 animate-pulse">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-80 glass-card rounded-2xl" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {PLATFORM_CARDS.map((card) => {
            const f = forms[card.id];
            const test = testResults[card.id];
            const isTesting = busyPlatform === `test:${card.id}`;
            const isSaving = busyPlatform === `save:${card.id}`;

            const isConnected =
              card.id === "tiktok"
                ? tiktokOAuth.connected || Boolean(f.accessToken.trim())
                : Boolean(f.accessToken.trim());

            return (
              <div
                key={card.id}
                className="glass-card rounded-2xl overflow-hidden flex flex-col justify-between"
              >
                {/* Card Top Accent Header */}
                <div
                  className={`px-5 py-4 bg-gradient-to-r ${card.accent} border-b border-white/10 flex items-start justify-between gap-3`}
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <Plug className="w-4 h-4 text-pink-300" />
                      <h2 className="font-bold text-base text-white">
                        {card.name}
                      </h2>
                    </div>
                    <p className="text-xs text-zinc-300/80 mt-0.5">
                      {card.subtitle}
                    </p>
                  </div>

                  <div className="flex flex-col items-end gap-1.5 shrink-0">
                    <span
                      className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${
                        isConnected
                          ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/40"
                          : "bg-zinc-900/80 text-zinc-400 border-white/15"
                      }`}
                    >
                      {isConnected ? "Đã kết nối" : "Chưa kết nối"}
                    </span>
                    <a
                      href={card.docsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] text-pink-300 hover:underline"
                    >
                      Lấy Token <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>

                {/* Card Body */}
                <div className="p-5 space-y-3.5">

                  {/* Multi-Fanpage Manager inside Facebook card */}
                  {card.id === "facebook" && (
                    <div className="rounded-xl bg-blue-500/[0.06] border border-blue-500/25 p-3.5 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-blue-200">
                          Danh sách Fanpage đã kết nối ({fbPages.length})
                        </span>
                        <span className="text-[10px] text-zinc-400">
                          Dán Page Token hoặc User Token để thêm nhiều Page
                        </span>
                      </div>

                      {fbPages.length > 0 && (
                        <div className="space-y-1.5">
                          {fbPages.map((p) => {
                            const isDefault = p.pageId === f.pageId;
                            return (
                              <div
                                key={p.pageId}
                                className={`flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 border text-xs ${
                                  isDefault
                                    ? "bg-blue-500/15 border-blue-400/40"
                                    : "bg-black/45 border-white/10"
                                }`}
                              >
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5">
                                    <span className="font-semibold text-white truncate">
                                      {p.name}
                                    </span>
                                    {isDefault && (
                                      <span className="shrink-0 text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/35 font-semibold">
                                        Mặc định
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[10px] text-zinc-400 font-mono">
                                    ID: {p.pageId}
                                  </div>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  {!isDefault && (
                                    <button
                                      type="button"
                                      onClick={() => handleSetDefaultFbPage(p.pageId)}
                                      disabled={Boolean(busyPlatform)}
                                      className="px-2 py-1 rounded-md bg-white/[0.06] hover:bg-blue-500/25 border border-white/10 text-[10px] font-medium text-blue-200"
                                    >
                                      Đặt mặc định
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteFbPage(p.pageId)}
                                    disabled={Boolean(busyPlatform)}
                                    className="p-1 rounded-md text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10"
                                    title="Xóa Fanpage này"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      <div className="flex gap-2 pt-1">
                        <input
                          type="password"
                          value={newPageToken}
                          onChange={(e) => setNewPageToken(e.target.value)}
                          placeholder="Dán Page Token (hoặc User Token) của Fanpage mới..."
                          className="flex-1 rounded-lg bg-black/55 border border-white/15 px-2.5 py-1.5 text-xs text-white font-mono placeholder:text-zinc-500 focus:outline-none focus:border-blue-400"
                        />
                        <button
                          type="button"
                          onClick={handleAddFbPage}
                          disabled={addingPage || !newPageToken.trim()}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold disabled:opacity-50 shrink-0"
                        >
                          {addingPage ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Plus className="w-3.5 h-3.5" />
                          )}
                          Thêm Page
                        </button>
                      </div>
                    </div>
                  )}

                  {/* TikTok OAuth quick bar (Multi-Channel) */}
                  {card.id === "tiktok" && (
                    <div className="rounded-xl bg-black/45 border border-white/10 p-3 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs">
                          <span className="text-zinc-400">Kênh TikTok OAuth: </span>
                          <strong
                            className={
                              tiktokAccounts.length > 0 || tiktokOAuth.connected
                                ? "text-emerald-300"
                                : "text-zinc-300"
                            }
                          >
                            {tiktokAccounts.length > 0
                              ? `Đã kết nối ${tiktokAccounts.length} kênh`
                              : tiktokOAuth.connected
                                ? `Đã kết nối (${tiktokOAuth.openId?.slice(0, 10)}...)`
                                : "Chưa đăng nhập OAuth"}
                          </strong>
                        </div>
                        <a
                          href="/api/tiktok/auth?returnTo=/connections"
                          className="px-3 py-1.5 rounded-lg bg-pink-600 hover:bg-pink-500 text-white text-[11px] font-semibold"
                        >
                          {tiktokAccounts.length > 0
                            ? "+ Thêm kênh TikTok"
                            : "Login TikTok"}
                        </a>
                      </div>
                      {tiktokAccounts.length > 0 && (
                        <div className="space-y-1.5 pt-1 border-t border-white/10">
                          {tiktokAccounts.map((acc) => (
                            <div
                              key={acc.openId}
                              className="flex items-center justify-between gap-2 rounded-lg bg-white/[0.04] px-2.5 py-1.5 text-xs"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                {acc.avatarUrl ? (
                                  // eslint-disable-next-line @next/next/no-img-element
                                  <img
                                    src={acc.avatarUrl}
                                    alt={acc.displayName}
                                    className="w-6 h-6 rounded-full object-cover border border-white/15 shrink-0"
                                  />
                                ) : (
                                  <span className="w-6 h-6 rounded-full bg-pink-500/20 text-pink-300 flex items-center justify-center text-[10px] font-bold shrink-0">
                                    TT
                                  </span>
                                )}
                                <div className="truncate">
                                  <span className="font-semibold text-white">
                                    {acc.displayName}
                                  </span>
                                  {acc.username && (
                                    <span className="text-zinc-400 ml-1">
                                      @{acc.username}
                                    </span>
                                  )}
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const nextName = window.prompt(
                                      "Đặt tên gợi nhớ cho kênh TikTok này:",
                                      acc.displayName,
                                    );
                                    if (!nextName || !nextName.trim()) return;
                                    const r = await fetch("/api/tiktok/accounts", {
                                      method: "PATCH",
                                      headers: { "Content-Type": "application/json" },
                                      body: JSON.stringify({
                                        openId: acc.openId,
                                        displayName: nextName.trim(),
                                      }),
                                    });
                                    if (r.ok) {
                                      setTiktokAccounts((prev) =>
                                        prev.map((x) =>
                                          x.openId === acc.openId
                                            ? { ...x, displayName: nextName.trim() }
                                            : x,
                                        ),
                                      );
                                    }
                                  }}
                                  className="px-2 py-1 rounded-md bg-zinc-900 hover:bg-white/10 border border-white/10 text-[10px] text-zinc-300"
                                >
                                  Đổi tên
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await fetch(
                                      `/api/tiktok/accounts?openId=${encodeURIComponent(acc.openId)}`,
                                      { method: "DELETE" },
                                    );
                                    setTiktokAccounts((prev) =>
                                      prev.filter((x) => x.openId !== acc.openId),
                                    );
                                  }}
                                  className="px-2 py-1 rounded-md bg-zinc-900 hover:bg-rose-500/20 border border-white/10 text-[10px] text-zinc-300 hover:text-rose-200"
                                >
                                  Gỡ kênh
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                        Tên tài khoản / Page
                      </label>
                      <input
                        value={f.accountName}
                        onChange={(e) =>
                          updateField(card.id, { accountName: e.target.value })
                        }
                        className="w-full rounded-xl bg-black/55 border border-white/10 px-3 py-2 text-xs text-white focus:outline-none focus:border-pink-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                        {card.idLabel}
                      </label>
                      <input
                        value={f.pageId}
                        onChange={(e) =>
                          updateField(card.id, { pageId: e.target.value })
                        }
                        placeholder={card.idPlaceholder}
                        className="w-full rounded-xl bg-black/55 border border-white/10 px-3 py-2 text-xs text-white font-mono placeholder:text-zinc-600 focus:outline-none focus:border-pink-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                      {card.tokenLabel}
                    </label>
                    <input
                      type="password"
                      value={f.accessToken}
                      onChange={(e) =>
                        updateField(card.id, { accessToken: e.target.value })
                      }
                      placeholder={card.tokenPlaceholder}
                      className="w-full rounded-xl bg-black/55 border border-white/10 px-3 py-2 text-xs text-white font-mono placeholder:text-zinc-600 focus:outline-none focus:border-pink-500"
                    />
                  </div>

                  {card.extraLabel && (
                    <div>
                      <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                        {card.extraLabel}
                      </label>
                      <input
                        value={f.adAccountId}
                        onChange={(e) =>
                          updateField(card.id, { adAccountId: e.target.value })
                        }
                        placeholder={card.extraPlaceholder}
                        className="w-full rounded-xl bg-black/55 border border-white/10 px-3 py-2 text-xs text-white font-mono placeholder:text-zinc-600 focus:outline-none focus:border-pink-500"
                      />
                    </div>
                  )}

                  {/* Test Result Banner */}
                  {test && (
                    <div
                      className={`rounded-xl px-3.5 py-2.5 text-xs border flex items-start gap-2 ${
                        test.ok
                          ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-200"
                          : "bg-rose-500/10 border-rose-500/30 text-rose-200"
                      }`}
                    >
                      {test.ok ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                      ) : (
                        <XCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                      )}
                      <div>
                        <div>{test.message}</div>
                        <div className="text-[10px] opacity-70 mt-0.5">
                          Kiểm tra lúc {test.checkedAt}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Action Buttons */}
                  <div className="pt-2 border-t border-white/[0.07] flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => handleTest(card.id)}
                      disabled={Boolean(busyPlatform)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/[0.05] hover:bg-pink-500/15 border border-white/10 hover:border-pink-500/40 text-xs font-medium text-zinc-200 hover:text-pink-200 transition-colors disabled:opacity-50"
                    >
                      {isTesting ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-pink-400" />
                      ) : (
                        <ShieldCheck className="w-3.5 h-3.5 text-pink-400" />
                      )}
                      {isTesting ? "Đang kiểm tra..." : "Kiểm tra kết nối"}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSave(card.id)}
                      disabled={Boolean(busyPlatform)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl btn-pink-glow text-white text-xs font-semibold disabled:opacity-50"
                    >
                      {isSaving ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Save className="w-3.5 h-3.5" />
                      )}
                      {isSaving ? "Đang lưu..." : "Lưu cấu hình"}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Facebook Target Groups Manager */}
      <div className="glass-card-pink rounded-2xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <Users className="w-4 h-4 text-pink-400" />
              Danh sách Facebook Group mục tiêu ({fbGroups.length})
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Lưu sẵn các Group bạn hay đăng để dùng nút <strong>Đăng vào Group (1-Click Copy & Mở)</strong> ngay trong Kho nội dung.
            </p>
          </div>
        </div>

        <form
          onSubmit={handleAddGroup}
          className="grid grid-cols-1 md:grid-cols-12 gap-2.5"
        >
          <input
            value={groupName}
            onChange={(e) => setGroupName(e.target.value)}
            placeholder="Tên Group (VD: Hội Săn Sale Gia Dụng)"
            required
            className="md:col-span-4 rounded-xl bg-black/55 border border-white/10 px-3 py-2 text-xs text-white placeholder:text-zinc-600 focus:outline-none focus:border-pink-500"
          />
          <input
            value={groupUrl}
            onChange={(e) => setGroupUrl(e.target.value)}
            placeholder="Link Group (https://www.facebook.com/groups/...)"
            required
            className="md:col-span-5 rounded-xl bg-black/55 border border-white/10 px-3 py-2 text-xs text-white placeholder:text-zinc-600 focus:outline-none focus:border-pink-500"
          />
          <input
            value={groupCategory}
            onChange={(e) => setGroupCategory(e.target.value)}
            placeholder="Ngành (tùy chọn)"
            className="md:col-span-2 rounded-xl bg-black/55 border border-white/10 px-3 py-2 text-xs text-white placeholder:text-zinc-600 focus:outline-none focus:border-pink-500"
          />
          <button
            type="submit"
            disabled={savingGroups}
            className="md:col-span-1 inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl btn-pink-glow text-white text-xs font-semibold disabled:opacity-50"
          >
            <Plus className="w-4 h-4" />
            Thêm
          </button>
        </form>

        {fbGroups.length === 0 ? (
          <div className="text-xs text-zinc-500 text-center py-6 bg-black/30 rounded-xl border border-white/[0.06]">
            Chưa có Facebook Group nào. Dán Tên + Link Group phía trên để thêm!
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {fbGroups.map((g) => (
              <div
                key={g.id}
                className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-black/45 border border-white/10"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-xs text-white truncate">
                      {g.name}
                    </span>
                    {g.category && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-pink-500/15 text-pink-300 border border-pink-500/25 shrink-0">
                        {g.category}
                      </span>
                    )}
                  </div>
                  <a
                    href={g.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] text-zinc-400 hover:text-pink-300 truncate max-w-full mt-0.5"
                  >
                    {g.url}
                    <ExternalLink className="w-3 h-3 shrink-0" />
                  </a>
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteGroup(g.id)}
                  disabled={savingGroups}
                  className="p-2 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 shrink-0"
                  title="Xóa Group"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

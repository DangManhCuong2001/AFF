"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ToastHost } from "@/components/ToastHost";
import {
  CalendarClock,
  FolderKanban,
  LayoutDashboard,
  Package,
  Plug,
  MessageSquareText,
  RefreshCw,
  Scissors,
  Shirt,
  TrendingUp,
  Settings,
  Users,
  Zap,
} from "lucide-react";

const NAV_ITEMS = [
  { href: "/dashboard", label: "Tổng quan", icon: LayoutDashboard },
  { href: "/products", label: "Kho sản phẩm", icon: Package },
  { href: "/library", label: "Kho nội dung", icon: FolderKanban },
  { href: "/schedule", label: "Lịch đăng & Hàng đợi", icon: CalendarClock },
  { href: "/remix", label: "Xào Video TQ", icon: Scissors },
  { href: "/fashion", label: "Thời trang AI", icon: Shirt },
  { href: "/groups", label: "Đăng Group FB", icon: Users },
  { href: "/chatbot", label: "Chatbot & Chốt đơn", icon: MessageSquareText },
  { href: "/ads", label: "Ads Rule Engine", icon: TrendingUp },
  { href: "/connections", label: "Kết nối kênh", icon: Plug },
  { href: "/settings", label: "Cài đặt chung", icon: Settings },
];

type ChannelPill = {
  id: "facebook" | "tiktok" | "threads" | "shopee";
  shortLabel: string;
  fullLabel: string;
  state: "connected" | "expired" | "disconnected";
  detail: string;
};

type ConnectionsApiResponse = {
  channels?: Array<{
    platform: "facebook" | "tiktok" | "threads" | "shopee";
    mode?: string;
    accountName?: string;
    credentials?: {
      accessToken?: string;
      pageId?: string;
    };
  }>;
  envStatus?: {
    facebookToken?: boolean;
  };
  tiktokOAuth?: {
    connected?: boolean;
    openId?: string | null;
    expiresAt?: number | null;
  };
};

const DEFAULT_PILLS: ChannelPill[] = [
  { id: "facebook", shortLabel: "FB", fullLabel: "Facebook", state: "disconnected", detail: "Chưa kết nối" },
  { id: "tiktok", shortLabel: "TikTok", fullLabel: "TikTok", state: "disconnected", detail: "Chưa kết nối" },
  { id: "threads", shortLabel: "Threads", fullLabel: "Threads", state: "disconnected", detail: "Chưa kết nối" },
  { id: "shopee", shortLabel: "Shopee", fullLabel: "Shopee", state: "disconnected", detail: "Chưa kết nối" },
];

function buildChannelPills(data: ConnectionsApiResponse): ChannelPill[] {
  const byPlatform = new Map((data.channels || []).map((c) => [c.platform, c]));

  const fb = byPlatform.get("facebook");
  const fbConnected = Boolean(
    (fb?.mode === "live" && fb?.credentials?.accessToken) ||
      data.envStatus?.facebookToken
  );
  const fbName =
    fb?.accountName && !fb.accountName.toLowerCase().includes("sandbox")
      ? fb.accountName
      : "Fanpage";

  const ttConnected = Boolean(data.tiktokOAuth?.connected);
  const ttExpired = Boolean(
    ttConnected &&
      data.tiktokOAuth?.expiresAt &&
      Date.now() >= data.tiktokOAuth.expiresAt
  );

  const threads = byPlatform.get("threads");
  const threadsConnected = Boolean(
    threads?.mode === "live" && threads?.credentials?.accessToken
  );

  const shopee = byPlatform.get("shopee");
  const shopeeConnected = Boolean(
    shopee?.mode === "live" && shopee?.credentials?.accessToken
  );

  return [
    {
      id: "facebook",
      shortLabel: "FB",
      fullLabel: "Facebook",
      state: fbConnected ? "connected" : "disconnected",
      detail: fbConnected ? fbName : "Chưa kết nối",
    },
    {
      id: "tiktok",
      shortLabel: "TikTok",
      fullLabel: "TikTok",
      state: ttExpired ? "expired" : ttConnected ? "connected" : "disconnected",
      detail: ttExpired
        ? "Token hết hạn"
        : ttConnected
          ? "Đã kết nối"
          : "Chưa kết nối",
    },
    {
      id: "threads",
      shortLabel: "Threads",
      fullLabel: "Threads",
      state: threadsConnected ? "connected" : "disconnected",
      detail: threadsConnected
        ? threads?.accountName || "Đã kết nối"
        : "Chưa kết nối",
    },
    {
      id: "shopee",
      shortLabel: "Shopee",
      fullLabel: "Shopee",
      state: shopeeConnected ? "connected" : "disconnected",
      detail: shopeeConnected
        ? shopee?.accountName || "Đã kết nối"
        : "Chưa kết nối",
    },
  ];
}

function SidebarNav() {
  const pathname = usePathname();
  return (
    <nav className="flex-1 p-3 space-y-1.5">
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const active =
          item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            className={`relative flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all ${
              active
                ? "bg-gradient-to-r from-pink-500/20 via-fuchsia-500/12 to-transparent text-pink-200 border border-pink-500/35 shadow-[0_0_20px_-8px_rgba(236,72,153,0.65)]"
                : "text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-100 border border-transparent"
            }`}
          >
            {active && (
              <span className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-5 rounded-r-full bg-gradient-to-b from-pink-400 to-fuchsia-500 shadow-[0_0_10px_#ec4899]" />
            )}
            <Icon
              className={`w-4 h-4 ${active ? "text-pink-400" : "text-zinc-500"}`}
            />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

function TopChannelHeader({
  pills,
  loading,
  onRefresh,
}: {
  pills: ChannelPill[];
  loading: boolean;
  onRefresh: () => void;
}) {
  const pathname = usePathname();
  const currentNav =
    NAV_ITEMS.find((item) =>
      item.href === "/" ? pathname === "/" : pathname.startsWith(item.href)
    ) || NAV_ITEMS[0];

  const connectedCount = pills.filter((p) => p.state === "connected").length;

  useEffect(() => {
    onRefresh();
  }, [pathname, onRefresh]);

  return (
    <header className="sticky top-0 z-30 h-14 px-6 lg:px-8 border-b border-white/[0.07] bg-[#09090e]/85 backdrop-blur-xl flex items-center justify-between gap-4">
      <div className="flex items-center gap-2.5 min-w-0">
        <span className="text-sm font-semibold text-zinc-100 truncate">
          {currentNav.label}
        </span>
        <span className="hidden sm:inline-flex items-center rounded-full bg-white/[0.05] border border-white/10 px-2 py-0.5 text-[11px] text-zinc-400">
          Đã nối {connectedCount}/{pills.length} kênh
        </span>
      </div>

      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
        {pills.map((pill) => {
          const isConnected = pill.state === "connected";
          const isExpired = pill.state === "expired";
          return (
            <Link
              key={pill.id}
              href="/connections"
              title={`${pill.fullLabel}: ${pill.detail} — Bấm để quản lý kết nối`}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium border whitespace-nowrap transition-all ${
                isConnected
                  ? "bg-emerald-500/12 text-emerald-200 border-emerald-400/35 hover:bg-emerald-500/20"
                  : isExpired
                    ? "bg-amber-500/12 text-amber-200 border-amber-400/35 hover:bg-amber-500/20"
                    : "bg-white/[0.03] text-zinc-500 border-white/10 hover:text-zinc-300 hover:border-white/20"
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  isConnected
                    ? "bg-emerald-400 shadow-[0_0_8px_#34d399]"
                    : isExpired
                      ? "bg-amber-400 animate-pulse"
                      : "bg-zinc-600"
                }`}
              />
              <span>{pill.shortLabel}</span>
              {isConnected && pill.detail !== "Đã kết nối" && (
                <span className="hidden xl:inline text-[10px] text-emerald-300/80 max-w-[110px] truncate">
                  · {pill.detail}
                </span>
              )}
              {isExpired && (
                <span className="hidden md:inline text-[10px] text-amber-300">
                  · Hết hạn
                </span>
              )}
            </Link>
          );
        })}

        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          title="Cập nhật lại trạng thái kết nối kênh"
          className="ml-1 p-1.5 rounded-lg border border-white/10 bg-white/[0.03] text-zinc-400 hover:text-zinc-100 hover:border-white/20 transition-colors disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
        </button>
      </div>
    </header>
  );
}

const STANDALONE_PATHS = new Set(["/", "/privacy", "/terms", "/data-deletion"]);

function AppShellInner({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isStandalone = STANDALONE_PATHS.has(pathname || "");
  const [pills, setPills] = useState<ChannelPill[]>(DEFAULT_PILLS);
  const [loadingStatus, setLoadingStatus] = useState(false);

  const loadChannelStatus = useCallback(async () => {
    if (isStandalone) return;
    setLoadingStatus(true);
    try {
      const res = await fetch("/api/connections", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as ConnectionsApiResponse;
      setPills(buildChannelPills(data));
    } catch {
      // ignore transient network errors
    } finally {
      setLoadingStatus(false);
    }
  }, [isStandalone]);

  useEffect(() => {
    if (isStandalone) return;
    const onFocus = () => void loadChannelStatus();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [loadChannelStatus, isStandalone]);

  if (isStandalone) {
    return (
      <>
        {children}
        <ToastHost />
      </>
    );
  }

  const connectedCount = pills.filter((p) => p.state === "connected").length;

  return (
    <div className="min-h-screen flex bg-grid-pattern text-zinc-100">
      <aside className="w-64 shrink-0 border-r border-white/[0.07] bg-[#09090e]/85 backdrop-blur-xl flex flex-col sticky top-0 h-screen">
        <Link
          href="/"
          className="h-16 px-5 border-b border-white/[0.07] flex items-center gap-3 hover:bg-white/[0.02] transition-colors"
        >
          <div className="w-9 h-9 rounded-xl btn-pink-glow text-white flex items-center justify-center">
            <Zap className="w-4 h-4 fill-white/20" />
          </div>
          <div>
            <div className="font-bold text-sm tracking-tight bg-gradient-to-r from-white via-pink-100 to-pink-400 bg-clip-text text-transparent">
              Vipee
            </div>
            <div className="text-[11px] text-pink-400/80 flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-pink-400 animate-pulse shadow-[0_0_8px_#ec4899]" />
              Marketing Automation · Đa kênh
            </div>
          </div>
        </Link>

        <Suspense fallback={<nav className="flex-1 p-3" />}>
          <SidebarNav />
        </Suspense>

        <div className="p-4 border-t border-white/[0.07]">
          <Link
            href="/connections"
            className="block rounded-xl glass-card-pink p-3.5 text-xs space-y-2 hover:border-pink-400/50 transition-colors"
          >
            <div className="flex items-center justify-between">
              <span className="font-semibold text-zinc-200">Kênh đã nối</span>
              <span className="inline-flex items-center gap-1 rounded-full bg-pink-500/20 text-pink-300 border border-pink-400/35 px-2 py-0.5 text-[10px] font-semibold">
                {connectedCount}/{pills.length}
              </span>
            </div>
            <div className="flex flex-wrap gap-1">
              {pills.map((pill) => (
                <span
                  key={pill.id}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] ${
                    pill.state === "connected"
                      ? "bg-emerald-500/15 border-emerald-400/35 text-emerald-200"
                      : pill.state === "expired"
                        ? "bg-amber-500/15 border-amber-400/35 text-amber-200"
                        : "bg-black/40 border-white/10 text-zinc-500"
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      pill.state === "connected"
                        ? "bg-emerald-400"
                        : pill.state === "expired"
                          ? "bg-amber-400"
                          : "bg-zinc-600"
                    }`}
                  />
                  {pill.shortLabel}
                </span>
              ))}
            </div>
          </Link>
        </div>
      </aside>

      <main className="flex-1 min-w-0 overflow-y-auto flex flex-col">
        <Suspense fallback={<div className="h-14 border-b border-white/[0.07]" />}>
          <TopChannelHeader
            pills={pills}
            loading={loadingStatus}
            onRefresh={loadChannelStatus}
          />
        </Suspense>
        <div className="max-w-6xl w-full mx-auto p-6 lg:p-8 flex-1">
          {children}
        </div>
      </main>
      <ToastHost />
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<>{children}</>}>
      <AppShellInner>{children}</AppShellInner>
    </Suspense>
  );
}

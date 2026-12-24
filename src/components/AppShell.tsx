"use client";

import { Suspense } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  FolderKanban,
  LayoutDashboard,
  Package,
  Plug,
  MessageSquareText,
  Scissors,
  TrendingUp,
  Settings,
  Users,
  Zap,
} from "lucide-react";

const NAV_ITEMS = [
  { href: "/", label: "Tổng quan", icon: LayoutDashboard },
  { href: "/products", label: "Kho sản phẩm", icon: Package },
  { href: "/library", label: "Kho nội dung", icon: FolderKanban },
  { href: "/remix", label: "Xào Video TQ", icon: Scissors },
  { href: "/groups", label: "Đăng Group FB", icon: Users },
  { href: "/chatbot", label: "Chatbot & Chốt đơn", icon: MessageSquareText },
  { href: "/ads", label: "Ads Rule Engine", icon: TrendingUp },
  { href: "/connections", label: "Kết nối kênh", icon: Plug },
  { href: "/settings", label: "Cài đặt chung", icon: Settings },
];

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

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen flex bg-grid-pattern text-zinc-100">
      <aside className="w-64 shrink-0 border-r border-white/[0.07] bg-[#09090e]/85 backdrop-blur-xl flex flex-col sticky top-0 h-screen">
        <div className="h-16 px-5 border-b border-white/[0.07] flex items-center gap-3">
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
        </div>

        <Suspense fallback={<nav className="flex-1 p-3" />}>
          <SidebarNav />
        </Suspense>

        <div className="p-4 border-t border-white/[0.07]">
          <div className="rounded-xl glass-card-pink p-3.5 text-xs space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-zinc-200">Kênh kích hoạt</span>
              <span className="inline-flex items-center gap-1 rounded-full bg-pink-500/20 text-pink-300 border border-pink-400/35 px-2 py-0.5 text-[10px] font-semibold">
                4 nền tảng
              </span>
            </div>
            <div className="flex flex-wrap gap-1">
              {["FB", "Threads", "TikTok", "Shopee"].map((k) => (
                <span
                  key={k}
                  className="px-2 py-0.5 rounded-md bg-black/40 border border-white/10 text-[10px] text-zinc-300"
                >
                  {k}
                </span>
              ))}
            </div>
          </div>
        </div>
      </aside>

      <main className="flex-1 min-w-0 overflow-y-auto">
        <div className="max-w-6xl mx-auto p-6 lg:p-8">{children}</div>
      </main>
    </div>
  );
}

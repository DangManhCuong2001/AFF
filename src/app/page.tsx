"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  Database,
  MessageSquareText,
  Package,
  Sparkles,
  TrendingUp,
} from "lucide-react";

interface OverviewData {
  storageMode: "supabase" | "local-sandbox";
  aiKeysConfigured: { gemini: boolean; openai: boolean };
  workspace: { name: string; aiProvider: string };
  channels: { platform: string; mode: string; accountName: string }[];
  plannedPlatforms: {
    id: string;
    name: string;
    status: "active" | "planned";
    note: string;
  }[];
  stats: {
    productsCount: number;
    publishedPostsCount: number;
    draftPostsCount: number;
    openConversationsCount: number;
    ordersCount: number;
    draftOrdersCount: number;
    activeCampaignsCount: number;
    totalAdSpend: number;
    activeRulesCount: number;
  };
  recentOrders: {
    id: string;
    customerName: string;
    phone: string;
    totalAmount: number;
    status: string;
    createdAt: string;
  }[];
  recentAdLogs: {
    id: string;
    campaignName: string;
    actionTaken: string;
    message: string;
    createdAt: string;
  }[];
}

export default function DashboardPage() {
  const [data, setData] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/overview")
      .then((r) => r.json())
      .then(setData)
      .finally(() => setLoading(false));
  }, []);

  if (loading || !data) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="h-8 w-64 bg-zinc-800 rounded" />
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 bg-zinc-900 border border-zinc-800 rounded-xl" />
          ))}
        </div>
      </div>
    );
  }

  const fbChannel = data.channels.find((c) => c.platform === "facebook");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight bg-gradient-to-r from-white via-pink-100 to-pink-400 bg-clip-text text-transparent">
            Trung tâm điều khiển Marketall
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Kiểm thử trọn vẹn luồng tự động hóa cho nền tảng{" "}
            <strong className="text-pink-400">Facebook & Đa kênh</strong> trên kiến trúc lõi sẵn sàng mở rộng.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full glass-card font-medium text-zinc-300">
            <Database className="w-3.5 h-3.5 text-pink-400" />
            DB:{" "}
            {data.storageMode === "supabase"
              ? "Supabase PostgreSQL"
              : "Local Sandbox (Sẵn sàng nối Supabase)"}
          </span>
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-pink-500/15 border border-pink-500/35 font-medium text-pink-300 shadow-[0_0_20px_-8px_rgba(236,72,153,0.7)]">
            Facebook: {fbChannel?.accountName || "Chưa kết nối"}
          </span>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="glass-card hover:border-pink-500/40 transition-all rounded-2xl p-5 hover:-translate-y-0.5">
          <div className="flex items-center justify-between text-zinc-400 text-xs font-medium">
            <span>Kho sản phẩm</span>
            <span className="w-8 h-8 rounded-lg bg-pink-500/15 border border-pink-500/25 flex items-center justify-center">
              <Package className="w-4 h-4 text-pink-400" />
            </span>
          </div>
          <div className="text-2xl font-bold text-white mt-3">
            {data.stats.productsCount}
          </div>
          <div className="text-xs text-zinc-500 mt-1">
            Nguồn dữ liệu chung cho Content & Chatbot
          </div>
        </div>

        <div className="glass-card hover:border-pink-500/40 transition-all rounded-2xl p-5 hover:-translate-y-0.5">
          <div className="flex items-center justify-between text-zinc-400 text-xs font-medium">
            <span>Bài viết đa kênh</span>
            <span className="w-8 h-8 rounded-lg bg-fuchsia-500/15 border border-fuchsia-500/25 flex items-center justify-center">
              <Sparkles className="w-4 h-4 text-fuchsia-400" />
            </span>
          </div>
          <div className="text-2xl font-bold text-white mt-3">
            {data.stats.publishedPostsCount}{" "}
            <span className="text-sm font-normal text-zinc-500">
              đã đăng / {data.stats.draftPostsCount} nháp
            </span>
          </div>
          <div className="text-xs text-zinc-500 mt-1">
            AI sinh bài & đăng qua ChannelAdapter
          </div>
        </div>

        <div className="glass-card hover:border-pink-500/40 transition-all rounded-2xl p-5 hover:-translate-y-0.5">
          <div className="flex items-center justify-between text-zinc-400 text-xs font-medium">
            <span>Đơn chốt từ Chatbot</span>
            <span className="w-8 h-8 rounded-lg bg-pink-500/15 border border-pink-500/25 flex items-center justify-center">
              <MessageSquareText className="w-4 h-4 text-pink-400" />
            </span>
          </div>
          <div className="text-2xl font-bold text-white mt-3">
            {data.stats.ordersCount}{" "}
            <span className="text-sm font-normal text-zinc-500">
              ({data.stats.draftOrdersCount} nháp)
            </span>
          </div>
          <div className="text-xs text-zinc-500 mt-1">
            Tự trích xuất SĐT & địa chỉ từ Messenger
          </div>
        </div>

        <div className="glass-card hover:border-pink-500/40 transition-all rounded-2xl p-5 hover:-translate-y-0.5">
          <div className="flex items-center justify-between text-zinc-400 text-xs font-medium">
            <span>Facebook Ads</span>
            <span className="w-8 h-8 rounded-lg bg-rose-500/15 border border-rose-500/25 flex items-center justify-center">
              <TrendingUp className="w-4 h-4 text-rose-400" />
            </span>
          </div>
          <div className="text-2xl font-bold text-white mt-3">
            {data.stats.totalAdSpend.toLocaleString("vi-VN")}đ
          </div>
          <div className="text-xs text-zinc-500 mt-1">
            {data.stats.activeCampaignsCount} campaign chạy · {data.stats.activeRulesCount} rule bảo vệ
          </div>
        </div>
      </div>

      {/* Quick E2E Test Walkthrough */}
      <div className="glass-card-pink rounded-2xl p-6">
        <h2 className="text-base font-semibold text-white">
          Lộ trình test nhanh luồng Facebook (4 bước)
        </h2>
        <p className="text-xs text-zinc-400 mt-1">
          Bấm lần lượt từng bước để kiểm thử toàn bộ vòng đời bán hàng tự động ngay trên máy của bạn:
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 mt-4">
          {[
            {
              step: "Bước 1",
              title: "Xem / Thêm sản phẩm",
              desc: "Đã có sẵn 2 sản phẩm mẫu (Bình giữ nhiệt & Áo Polo) kèm USP và FAQ.",
              href: "/products",
              done: data.stats.productsCount > 0,
            },
            {
              step: "Bước 2",
              title: "AI viết & đăng bài FB",
              desc: "Chọn sản phẩm → sinh bài bán hàng FB → bấm đăng thử qua FacebookAdapter.",
              href: "/content",
              done: data.stats.publishedPostsCount > 0,
            },
            {
              step: "Bước 3",
              title: "Test Chatbot chốt đơn",
              desc: "Đóng vai khách nhắn hỏi giá & gửi SĐT trong Simulator để AI tự lên đơn nháp.",
              href: "/chatbot",
              done: data.stats.ordersCount > 0,
            },
            {
              step: "Bước 4",
              title: "Chạy Ads Rule cắt lỗ",
              desc: "Mô phỏng chi tiêu FB Ads và chạy Rule tự động tắt campaign 0 tin nhắn.",
              href: "/ads",
              done: data.recentAdLogs.length > 0,
            },
          ].map((item) => (
            <Link
              key={item.step}
              href={item.href}
              className="group bg-zinc-950/70 border border-zinc-800 hover:border-pink-500/50 hover:bg-pink-500/5 rounded-xl p-4 flex flex-col justify-between transition-colors"
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-pink-400">
                    {item.step}
                  </span>
                  {item.done && (
                    <CheckCircle2 className="w-4 h-4 text-pink-400" />
                  )}
                </div>
                <div className="font-semibold text-sm text-white mt-1">
                  {item.title}
                </div>
                <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                  {item.desc}
                </p>
              </div>
              <div className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-pink-400 group-hover:translate-x-0.5 transition-transform">
                Mở module <ArrowRight className="w-3.5 h-3.5" />
              </div>
            </Link>
          ))}
        </div>
      </div>

      {/* Bottom grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-[#111116] border border-zinc-800 rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-semibold text-sm text-white">
              Đơn hàng mới nhất từ AI Chatbot
            </h3>
            <Link
              href="/chatbot"
              className="text-xs text-pink-400 hover:text-pink-300 hover:underline"
            >
              Xem tất cả
            </Link>
          </div>
          {data.recentOrders.length === 0 ? (
            <p className="text-xs text-zinc-500 py-6 text-center">
              Chưa có đơn hàng nào. Hãy vào mục <strong className="text-zinc-300">Chatbot & Chốt đơn</strong> và nhắn thử SĐT để test AI tự tạo đơn!
            </p>
          ) : (
            <div className="space-y-2.5">
              {data.recentOrders.map((o) => (
                <div
                  key={o.id}
                  className="flex items-center justify-between text-xs p-3 rounded-lg bg-zinc-950 border border-zinc-800"
                >
                  <div>
                    <div className="font-medium text-zinc-100">
                      {o.customerName} · {o.phone}
                    </div>
                    <div className="text-pink-400 mt-0.5 font-medium">
                      {o.totalAmount.toLocaleString("vi-VN")}đ
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full font-medium ${
                      o.status === "confirmed"
                        ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                        : o.status === "cancelled"
                          ? "bg-zinc-800 text-zinc-400"
                          : "bg-pink-500/15 text-pink-300 border border-pink-500/30"
                    }`}
                  >
                    {o.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-[#111116] border border-zinc-800 rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-semibold text-sm text-white">
              Kiến trúc mở rộng đa kênh (Channel Registry)
            </h3>
            <Link
              href="/settings"
              className="text-xs text-pink-400 hover:text-pink-300 hover:underline"
            >
              Cấu hình
            </Link>
          </div>
          <div className="space-y-2.5">
            {data.plannedPlatforms.map((p) => (
              <div
                key={p.id}
                className="flex items-start justify-between gap-3 text-xs p-3 rounded-lg bg-zinc-950 border border-zinc-800"
              >
                <div>
                  <div className="font-medium text-zinc-100">{p.name}</div>
                  <div className="text-zinc-500 mt-0.5">{p.note}</div>
                </div>
                <span
                  className={`shrink-0 px-2 py-0.5 rounded-full font-medium ${
                    p.status === "active"
                      ? "bg-pink-500/15 text-pink-300 border border-pink-500/30"
                      : "bg-zinc-800 text-zinc-400"
                  }`}
                >
                  {p.status === "active" ? "Đang test" : "Sẵn sàng mở rộng"}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

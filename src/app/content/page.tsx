"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Send, Sparkles } from "lucide-react";
import type {
  ChannelConnection,
  ContentFormat,
  ContentItem,
  Product,
} from "@/types/domain";

const FORMAT_OPTIONS: { value: ContentFormat; label: string; desc: string }[] = [
  {
    value: "fb_sales_post",
    label: "Bài bán hàng trực tiếp (Sales Post)",
    desc: "Nêu rõ ưu đãi, USP, chính sách ship và CTA inbox/comment.",
  },
  {
    value: "fb_storytelling",
    label: "Bài kể chuyện / Review thật",
    desc: "Dẫn dắt từ trải nghiệm thực tế, tạo niềm tin tự nhiên.",
  },
  {
    value: "fb_seeding",
    label: "Bài Seeding / Kéo tương tác",
    desc: "Ngắn gọn, đặt câu hỏi mở để kéo comment chấm (.).",
  },
];

export default function ContentPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [contents, setContents] = useState<ContentItem[]>([]);
  const [fbChannel, setFbChannel] = useState<ChannelConnection | null>(null);

  const [selectedProductId, setSelectedProductId] = useState("");
  const [format, setFormat] = useState<ContentFormat>("fb_sales_post");
  const [tone, setTone] = useState("Gần gũi, tự nhiên, chốt đơn khéo");
  const [generating, setGenerating] = useState(false);
  const [publishingId, setPublishingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  async function loadData() {
    const res = await fetch("/api/content");
    const data = await res.json();
    const prods: Product[] = data.products || [];
    setProducts(prods);
    setContents(data.contents || []);
    const fb = (data.channels || []).find(
      (c: ChannelConnection) => c.platform === "facebook"
    );
    setFbChannel(fb || null);
    if (!selectedProductId && prods.length > 0) {
      setSelectedProductId(prods[0].id);
    }
  }

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedProductId) return;
    setGenerating(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/content", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId: selectedProductId,
          platform: "facebook",
          format,
          tone,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback(`Lỗi: ${data.error}`);
      } else {
        setFeedback(`Đã sinh bài Facebook mới (${data.providerUsed}).`);
        await loadData();
      }
    } finally {
      setGenerating(false);
    }
  }

  async function handlePublish(id: string) {
    setPublishingId(id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/content/${id}/publish`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "publish" }),
      });
      const data = await res.json();
      setFeedback(data.result?.log || data.error || "Đã xử lý đăng bài.");
      await loadData();
    } finally {
      setPublishingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            AI Content Studio & Đăng bài Facebook
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Sinh bài từ Kho sản phẩm và xuất bản qua{" "}
            <code className="text-xs bg-zinc-900 border border-zinc-800 text-pink-300 px-1.5 py-0.5 rounded">
              FacebookAdapter
            </code>{" "}
            ({fbChannel?.mode === "live" ? "Chế độ LIVE Graph API" : "Chế độ Sandbox"}).
          </p>
        </div>
      </div>

      {feedback && (
        <div className="rounded-lg bg-pink-500/10 border border-pink-500/30 px-4 py-3 text-xs text-pink-200">
          {feedback}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <form
          onSubmit={handleGenerate}
          className="bg-[#111116] border border-zinc-800 rounded-xl p-5 space-y-4 h-fit"
        >
          <h2 className="font-semibold text-sm text-white">
            Tạo nội dung AI cho Facebook
          </h2>

          <div>
            <label className="block text-xs font-medium text-zinc-300 mb-1">
              Chọn sản phẩm
            </label>
            <select
              value={selectedProductId}
              onChange={(e) => setSelectedProductId(e.target.value)}
              className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-white"
            >
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.price.toLocaleString("vi-VN")}đ)
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-300 mb-1.5">
              Định dạng bài Facebook
            </label>
            <div className="space-y-2">
              {FORMAT_OPTIONS.map((opt) => (
                <label
                  key={opt.value}
                  className={`block p-3 rounded-lg border cursor-pointer text-xs transition-colors ${
                    format === opt.value
                      ? "border-pink-500/60 bg-pink-500/10"
                      : "border-zinc-800 bg-zinc-950/60 hover:border-zinc-700"
                  }`}
                >
                  <div className="flex items-center gap-2 font-medium text-white">
                    <input
                      type="radio"
                      name="format"
                      checked={format === opt.value}
                      onChange={() => setFormat(opt.value)}
                      className="accent-pink-500"
                    />
                    {opt.label}
                  </div>
                  <p className="text-zinc-400 mt-1 pl-5">{opt.desc}</p>
                </label>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-300 mb-1">
              Giọng văn (Tone)
            </label>
            <input
              value={tone}
              onChange={(e) => setTone(e.target.value)}
              className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-white"
            />
          </div>

          <button
            type="submit"
            disabled={generating || !selectedProductId}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-pink-600 hover:bg-pink-500 text-white text-sm font-medium shadow-lg shadow-pink-600/20 disabled:opacity-50"
          >
            <Sparkles className="w-4 h-4" />
            {generating ? "AI đang viết bài..." : "AI Sinh bài Facebook"}
          </button>
        </form>

        <div className="lg:col-span-2 space-y-4">
          {contents.length === 0 ? (
            <div className="bg-[#111116] border border-zinc-800 rounded-xl p-8 text-center text-sm text-zinc-400">
              Chưa có bài viết nào. Chọn 1 sản phẩm bên trái và bấm{" "}
              <strong className="text-pink-400">AI Sinh bài Facebook</strong> để bắt đầu test luồng!
            </div>
          ) : (
            contents.map((item) => (
              <div
                key={item.id}
                className="bg-[#111116] border border-zinc-800 rounded-xl p-5 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-semibold uppercase px-2 py-0.5 rounded bg-pink-500/15 text-pink-300 border border-pink-500/30">
                        Facebook
                      </span>
                      <span
                        className={`text-[11px] font-medium px-2 py-0.5 rounded-full ${
                          item.status === "published"
                            ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                            : item.status === "failed"
                              ? "bg-rose-500/15 text-rose-300 border border-rose-500/30"
                              : "bg-zinc-800 text-zinc-300"
                        }`}
                      >
                        {item.status === "published"
                          ? "Đã đăng"
                          : item.status === "failed"
                            ? "Lỗi đăng"
                            : "Bản nháp"}
                      </span>
                    </div>
                    <h3 className="font-semibold text-base text-white mt-2">
                      {item.title}
                    </h3>
                  </div>

                  {item.status !== "published" ? (
                    <button
                      onClick={() => handlePublish(item.id)}
                      disabled={publishingId === item.id}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-pink-600 hover:bg-pink-500 text-white text-xs font-medium disabled:opacity-50"
                    >
                      <Send className="w-3.5 h-3.5" />
                      {publishingId === item.id
                        ? "Đang đăng..."
                        : fbChannel?.mode === "live"
                          ? "Đăng lên FB Page (LIVE)"
                          : "Đăng thử Facebook (Sandbox)"}
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-300 bg-emerald-500/10 px-3 py-1.5 rounded-lg border border-emerald-500/30">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Post ID: {item.externalPostId}
                    </span>
                  )}
                </div>

                <div className="whitespace-pre-wrap text-sm text-zinc-200 bg-zinc-950 border border-zinc-800 rounded-lg p-4 leading-relaxed">
                  {item.body}
                  {item.cta && `\n\n👉 ${item.cta}`}
                  {item.hashtags.length > 0 &&
                    `\n\n${item.hashtags.join(" ")}`}
                </div>

                {item.publishLog && (
                  <div className="text-xs text-zinc-400 font-mono bg-zinc-950 border border-zinc-800/80 px-3 py-2 rounded">
                    {item.publishLog}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

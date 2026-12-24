"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  FolderKanban,
  HelpCircle,
  Package,
  Tag,
  Truck,
} from "lucide-react";
import type { ContentItem, Product, ProductSource } from "@/types/domain";

const SOURCE_LABELS: Record<ProductSource, string> = {
  tiktokshop: "TikTok Shop",
  shopee: "Shopee",
  facebook: "Facebook",
  website: "Website",
  manual: "Tự nhập",
};

function ProductDetailInner() {
  const params = useParams<{ id: string }>();
  const productId = params?.id;

  const [product, setProduct] = useState<Product | null>(null);
  const [contents, setContents] = useState<ContentItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!productId) return;
    fetch(`/api/products/${productId}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data) {
          setProduct(data.product);
          setContents(data.contents || []);
        }
      })
      .finally(() => setLoading(false));
  }, [productId]);

  if (loading) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="h-6 w-40 bg-zinc-800 rounded" />
        <div className="h-44 glass-card rounded-2xl" />
      </div>
    );
  }

  if (!product) {
    return (
      <div className="glass-card rounded-2xl p-8 text-center space-y-3">
        <p className="text-sm text-zinc-400">Không tìm thấy sản phẩm này.</p>
        <Link
          href="/products"
          className="inline-flex items-center gap-1.5 text-xs text-pink-400 hover:underline"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Quay lại Kho sản phẩm
        </Link>
      </div>
    );
  }

  const publishedCount = contents.filter((c) => c.status === "published").length;
  const draftCount = contents.length - publishedCount;
  const discountPct =
    product.compareAtPrice && product.compareAtPrice > product.price
      ? Math.round(
          ((product.compareAtPrice - product.price) / product.compareAtPrice) *
            100
        )
      : null;

  return (
    <div className="space-y-6">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/products"
          className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-pink-300 transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Quay lại Kho sản phẩm
        </Link>

        <Link
          href={`/library?productId=${encodeURIComponent(product.id)}`}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl btn-pink-glow text-white text-xs font-semibold"
        >
          <FolderKanban className="w-4 h-4" />
          Mở kho nội dung của sản phẩm này
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>

      {/* Product Hero */}
      <div className="glass-card-pink rounded-2xl p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-pink-500/20 text-pink-200 border border-pink-400/40">
                Nguồn: {SOURCE_LABELS[product.source || "manual"]}
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-white/[0.05] text-zinc-300 border border-white/10">
                <Tag className="w-3 h-3 text-pink-400" />
                {product.category}
              </span>
              {discountPct && (
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/30">
                  Giảm {discountPct}%
                </span>
              )}
              <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-black/40 border border-white/10 text-zinc-400">
                ID: {product.id}
              </span>
            </div>

            <h1 className="text-2xl font-bold tracking-tight text-white">
              {product.name}
            </h1>

            <div className="flex items-baseline gap-3">
              <span className="text-2xl font-bold bg-gradient-to-r from-pink-400 to-fuchsia-300 bg-clip-text text-transparent">
                {product.price.toLocaleString("vi-VN")}đ
              </span>
              {product.compareAtPrice && (
                <span className="text-sm text-zinc-500 line-through">
                  {product.compareAtPrice.toLocaleString("vi-VN")}đ
                </span>
              )}
            </div>
          </div>

          {/* Quick stats */}
          <div className="grid grid-cols-2 gap-3 min-w-[220px]">
            <div className="rounded-xl bg-black/40 border border-white/10 p-3">
              <div className="text-[11px] text-zinc-400 flex items-center gap-1">
                <Package className="w-3.5 h-3.5 text-pink-400" />
                Tồn kho
              </div>
              <div className="text-lg font-bold text-white mt-1">
                {product.stockQty}
              </div>
            </div>
            <div className="rounded-xl bg-black/40 border border-white/10 p-3">
              <div className="text-[11px] text-zinc-400 flex items-center gap-1">
                <FolderKanban className="w-3.5 h-3.5 text-pink-400" />
                Kho nội dung
              </div>
              <div className="text-lg font-bold text-pink-300 mt-1">
                {contents.length}{" "}
                <span className="text-[11px] font-normal text-zinc-400">bài</span>
              </div>
            </div>
          </div>
        </div>

        {product.productUrl && (
          <div className="flex items-center gap-2 text-xs pt-2 border-t border-white/10">
            <span className="text-zinc-400 shrink-0">Link sản phẩm gốc:</span>
            <a
              href={product.productUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-pink-300 hover:text-pink-200 hover:underline truncate"
            >
              {product.productUrl}
              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
            </a>
          </div>
        )}

        {product.images && product.images.length > 0 && (
          <div className="flex gap-2.5 overflow-x-auto pt-2 border-t border-white/10">
            {product.images.map((img, i) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={i}
                src={img}
                alt={`${product.name} ${i + 1}`}
                className="w-20 h-20 rounded-xl object-cover border border-white/15 shrink-0"
              />
            ))}
          </div>
        )}

        {product.description && (
          <p className="text-sm text-zinc-200 leading-relaxed pt-2 border-t border-white/10">
            {product.description}
          </p>
        )}
      </div>

      {/* Detail Sections Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* USP */}
        <div className="glass-card rounded-2xl p-5 space-y-3">
          <h2 className="text-sm font-semibold text-white flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-pink-400" />
            Điểm nổi bật (USP)
          </h2>
          {product.usp.length === 0 ? (
            <p className="text-xs text-zinc-500">Chưa có điểm nổi bật nào.</p>
          ) : (
            <ul className="space-y-2">
              {product.usp.map((u, idx) => (
                <li
                  key={idx}
                  className="text-xs text-zinc-200 bg-black/40 border border-white/[0.07] rounded-xl px-3.5 py-2.5 flex items-start gap-2"
                >
                  <span className="text-pink-400 font-bold">✦</span>
                  <span>{u}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Shipping & Vault Link */}
        <div className="space-y-6">
          <div className="glass-card rounded-2xl p-5 space-y-2.5">
            <h2 className="text-sm font-semibold text-white flex items-center gap-2">
              <Truck className="w-4 h-4 text-pink-400" />
              Chính sách giao hàng & Bảo hành
            </h2>
            <p className="text-xs text-zinc-300 leading-relaxed bg-black/40 border border-white/[0.07] rounded-xl p-3.5">
              {product.shippingPolicy}
            </p>
          </div>

          <div className="glass-card rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="text-sm font-semibold text-white">
                Kho nội dung riêng của sản phẩm
              </div>
              <p className="text-xs text-zinc-400 mt-1">
                Hiện có <strong className="text-pink-300">{publishedCount} bài đã đăng</strong> và{" "}
                <strong className="text-zinc-200">{draftCount} bản nháp</strong> trên các nền tảng.
              </p>
            </div>
            <Link
              href={`/library?productId=${encodeURIComponent(product.id)}`}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-pink-500/15 hover:bg-pink-500/25 border border-pink-500/35 text-pink-200 text-xs font-semibold transition-colors"
            >
              Chuyển sang Kho nội dung
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      </div>

      {/* FAQ for Chatbot */}
      <div className="glass-card rounded-2xl p-5 space-y-3">
        <h2 className="text-sm font-semibold text-white flex items-center gap-2">
          <HelpCircle className="w-4 h-4 text-pink-400" />
          Bộ câu hỏi thường gặp (FAQ cho AI Chatbot chốt đơn)
        </h2>
        {product.faq.length === 0 ? (
          <p className="text-xs text-zinc-500">
            Chưa có FAQ nào cho sản phẩm này.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {product.faq.map((f, idx) => (
              <div
                key={idx}
                className="rounded-xl bg-black/40 border border-white/[0.07] p-4 space-y-1.5"
              >
                <div className="text-xs font-semibold text-pink-300">
                  Hỏi: {f.q}
                </div>
                <div className="text-xs text-zinc-300 leading-relaxed">
                  Đáp: {f.a}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default function ProductDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4 animate-pulse">
          <div className="h-6 w-40 bg-zinc-800 rounded" />
          <div className="h-44 glass-card rounded-2xl" />
        </div>
      }
    >
      <ProductDetailInner />
    </Suspense>
  );
}

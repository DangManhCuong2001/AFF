"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  ExternalLink,
  Link2,
  Loader2,
  Package,
  Plus,
  Search,
  Sparkles,
  Tag,
  Trash2,
  X,
} from "lucide-react";
import type { Product, ProductSource } from "@/types/domain";

const SOURCE_META: Record<ProductSource, { label: string; badge: string }> = {
  tiktokshop: {
    label: "TikTok Shop",
    badge: "bg-pink-500/20 text-pink-300 border-pink-500/35",
  },
  shopee: {
    label: "Shopee",
    badge: "bg-orange-500/20 text-orange-300 border-orange-500/35",
  },
  facebook: {
    label: "Facebook",
    badge: "bg-blue-500/20 text-blue-300 border-blue-500/35",
  },
  website: {
    label: "Website",
    badge: "bg-emerald-500/20 text-emerald-300 border-emerald-500/35",
  },
  manual: {
    label: "Tự nhập",
    badge: "bg-zinc-800 text-zinc-300 border-zinc-700",
  },
};

function detectSourceFromUrl(url: string): ProductSource | null {
  const lower = url.toLowerCase();
  if (lower.includes("tiktok.com")) return "tiktokshop";
  if (lower.includes("shopee.vn") || lower.includes("shp.ee")) return "shopee";
  if (lower.includes("facebook.com") || lower.includes("fb.com"))
    return "facebook";
  if (lower.startsWith("http://") || lower.startsWith("https://"))
    return "website";
  return null;
}

export default function ProductsPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  // Filter & Modal states
  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [isModalOpen, setIsModalOpen] = useState(false);

  // Modal form fields
  const [source, setSource] = useState<ProductSource>("tiktokshop");
  const [productUrl, setProductUrl] = useState("");
  const [importingUrl, setImportingUrl] = useState(false);
  const [importMsg, setImportMsg] = useState<string | null>(null);
  const [importedImages, setImportedImages] = useState<string[]>([]);

  const [name, setName] = useState("");
  const [category, setCategory] = useState("");
  const [price, setPrice] = useState("");
  const [compareAtPrice, setCompareAtPrice] = useState("");
  const [stockQty, setStockQty] = useState("");
  const [description, setDescription] = useState("");
  const [uspText, setUspText] = useState("");
  const [shippingPolicy, setShippingPolicy] = useState("");

  async function loadProducts() {
    setLoading(true);
    const res = await fetch("/api/products");
    const data = await res.json();
    setProducts(data.products || []);
    setLoading(false);
  }

  useEffect(() => {
    loadProducts();
  }, []);

  // Close modal on ESC
  useEffect(() => {
    if (!isModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsModalOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isModalOpen]);

  const categories = useMemo(() => {
    const set = new Set(products.map((p) => p.category).filter(Boolean));
    return ["all", ...Array.from(set)];
  }, [products]);

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      const matchCat =
        selectedCategory === "all" || p.category === selectedCategory;
      const q = search.trim().toLowerCase();
      const matchSearch =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q);
      return matchCat && matchSearch;
    });
  }, [products, search, selectedCategory]);

  async function handleImportTikTokUrl() {
    if (!productUrl.trim()) return;
    setImportingUrl(true);
    setImportMsg(null);
    try {
      const res = await fetch("/api/products/import-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: productUrl.trim() }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        if (data.product?.productUrl) {
          setProductUrl(String(data.product.productUrl));
        }
        setSource("tiktokshop");
        setImportMsg(
          data.message || data.error || "Không quét được link, bạn có thể nhập tay bên dưới (link vẫn được giữ lại)."
        );
      } else if (data.product) {
        setSource("tiktokshop");
        if (data.product.productUrl) {
          setProductUrl(String(data.product.productUrl));
        }
        setName(data.product.name ? String(data.product.name) : "");
        setPrice(
          data.product.price && Number(data.product.price) > 0
            ? String(data.product.price)
            : ""
        );
        setCompareAtPrice(
          data.product.originalPrice && Number(data.product.originalPrice) > 0
            ? String(data.product.originalPrice)
            : ""
        );
        setDescription(
          data.product.description ? String(data.product.description) : ""
        );
        if (data.product.category) setCategory(String(data.product.category));
        const imgs: string[] = [];
        if (Array.isArray(data.product.images)) imgs.push(...data.product.images);
        if (Array.isArray(data.product.assets)) {
          for (const a of data.product.assets) {
            if (a?.url && !imgs.includes(a.url)) imgs.push(a.url);
          }
        }
        setImportedImages(imgs);
        setImportMsg(
          `Đã quét từ TikTok Shop (${imgs.length} ảnh HD). Các ô trống là trường không có trên link — bạn có thể điền thêm nếu cần.`
        );
      }
    } catch {
      setImportMsg("Lỗi kết nối khi quét link TikTok Shop.");
    } finally {
      setImportingUrl(false);
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setSubmitting(true);
    const res = await fetch("/api/products", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        category: category.trim() || "Chưa phân loại",
        source,
        price: Number(price) || 0,
        compareAtPrice: compareAtPrice ? Number(compareAtPrice) : null,
        description,
        usp: uspText
          .split("\n")
          .map((s) => s.trim())
          .filter(Boolean),
        shippingPolicy: shippingPolicy.trim(),
        productUrl: productUrl.trim() || null,
        images: importedImages,
        stockQty: stockQty ? Number(stockQty) : 0,
      }),
    });
    setSubmitting(false);
    if (res.ok) {
      setSource("tiktokshop");
      setProductUrl("");
      setImportMsg(null);
      setImportedImages([]);
      setName("");
      setCategory("");
      setPrice("");
      setCompareAtPrice("");
      setStockQty("");
      setDescription("");
      setUspText("");
      setShippingPolicy("");
      setIsModalOpen(false);
      loadProducts();
    }
  }

  async function handleSeed() {
    setSubmitting(true);
    await fetch("/api/products", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "seed" }),
    });
    setSubmitting(false);
    loadProducts();
  }

  async function handleDelete(id: string) {
    await fetch(`/api/products/${id}`, { method: "DELETE" });
    loadProducts();
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight bg-gradient-to-r from-white via-pink-100 to-pink-400 bg-clip-text text-transparent">
            Kho sản phẩm
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Quản lý thông tin sản phẩm gốc (giá, USP, FAQ, chính sách ship) dùng chung cho AI Content & Chatbot.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={handleSeed}
            disabled={submitting}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 text-zinc-200 text-xs font-medium transition-colors disabled:opacity-50"
          >
            <Sparkles className="w-4 h-4 text-pink-400" />
            Thêm 2 mẫu test
          </button>
          <button
            onClick={() => setIsModalOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl btn-pink-glow text-white text-sm font-semibold cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Thêm sản phẩm mới
          </button>
        </div>
      </div>

      {/* Search & Category Filter Bar */}
      <div className="glass-card rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm theo tên sản phẩm, mô tả, ngành hàng..."
            className="w-full rounded-xl bg-black/50 border border-white/10 pl-10 pr-4 py-2 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-pink-500/60 focus:ring-2 focus:ring-pink-500/20"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {categories.map((cat) => (
            <button
              key={cat}
              onClick={() => setSelectedCategory(cat)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                selectedCategory === cat
                  ? "bg-pink-500/20 text-pink-200 border border-pink-500/40"
                  : "bg-white/[0.03] text-zinc-400 border border-transparent hover:text-zinc-200 hover:bg-white/[0.06]"
              }`}
            >
              {cat === "all" ? `Tất cả (${products.length})` : cat}
            </button>
          ))}
        </div>
      </div>

      {/* Products Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 animate-pulse">
          {[1, 2].map((i) => (
            <div key={i} className="h-56 glass-card rounded-2xl" />
          ))}
        </div>
      ) : filteredProducts.length === 0 ? (
        <div className="glass-card rounded-2xl p-12 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-pink-500/15 border border-pink-500/30 text-pink-400 flex items-center justify-center mx-auto">
            <Package className="w-6 h-6" />
          </div>
          <div>
            <p className="text-sm font-medium text-white">
              Chưa có sản phẩm nào phù hợp
            </p>
            <p className="text-xs text-zinc-400 mt-1">
              Nhấn nút <strong className="text-pink-400">Thêm sản phẩm mới</strong> để mở form nhập hoặc tạo nhanh 2 sản phẩm mẫu.
            </p>
          </div>
          <button
            onClick={() => setIsModalOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl btn-pink-glow text-white text-xs font-semibold"
          >
            <Plus className="w-4 h-4" />
            Thêm sản phẩm đầu tiên
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {filteredProducts.map((p) => {
            const discountPct =
              p.compareAtPrice && p.compareAtPrice > p.price
                ? Math.round(
                    ((p.compareAtPrice - p.price) / p.compareAtPrice) * 100
                  )
                : null;

            return (
              <div
                key={p.id}
                className="group glass-card hover:border-pink-500/40 rounded-2xl p-5 flex flex-col justify-between gap-4 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_18px_40px_-18px_rgba(236,72,153,0.35)]"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      {p.images && p.images[0] && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={p.images[0]}
                          alt={p.name}
                          className="w-14 h-14 rounded-xl object-cover border border-white/10 shrink-0"
                        />
                      )}
                      <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${
                            SOURCE_META[p.source || "manual"].badge
                          }`}
                        >
                          {SOURCE_META[p.source || "manual"].label}
                        </span>
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-white/[0.05] text-zinc-300 border border-white/10">
                          <Tag className="w-3 h-3 text-pink-400" />
                          {p.category}
                        </span>
                        {discountPct && (
                          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/30">
                            -{discountPct}%
                          </span>
                        )}
                      </div>
                      <Link
                        href={`/products/${p.id}`}
                        className="block font-bold text-base text-white group-hover:text-pink-300 transition-colors"
                      >
                        {p.name}
                      </Link>
                      </div>
                    </div>

                    <button
                      onClick={() => handleDelete(p.id)}
                      className="p-2 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors shrink-0"
                      title="Xóa sản phẩm"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="flex items-baseline gap-2.5">
                    <span className="text-xl font-bold bg-gradient-to-r from-pink-400 to-fuchsia-300 bg-clip-text text-transparent">
                      {p.price.toLocaleString("vi-VN")}đ
                    </span>
                    {p.compareAtPrice && (
                      <span className="text-xs text-zinc-500 line-through">
                        {p.compareAtPrice.toLocaleString("vi-VN")}đ
                      </span>
                    )}
                    <span className="text-xs text-zinc-400">
                      · Tồn kho: <strong className="text-zinc-200">{p.stockQty}</strong>
                    </span>
                  </div>

                  {p.description && (
                    <p className="text-xs text-zinc-400 leading-relaxed line-clamp-2">
                      {p.description}
                    </p>
                  )}

                  {p.usp.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {p.usp.slice(0, 3).map((u, idx) => (
                        <span
                          key={idx}
                          className="text-[11px] bg-white/[0.04] text-pink-200/90 border border-white/10 px-2.5 py-1 rounded-lg"
                        >
                          ✦ {u}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="pt-3.5 border-t border-white/[0.07] flex items-center justify-between gap-3">
                  {p.productUrl ? (
                    <a
                      href={p.productUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] text-pink-300 hover:text-pink-200 truncate max-w-[55%]"
                    >
                      <ExternalLink className="w-3 h-3 shrink-0" />
                      Link sản phẩm gốc
                    </a>
                  ) : (
                    <span className="text-[11px] text-zinc-500 truncate max-w-[55%]">
                      {p.shippingPolicy || "Chưa gắn link sản phẩm"}
                    </span>
                  )}
                  <Link
                    href={`/products/${p.id}`}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl btn-pink-glow text-white text-xs font-semibold shrink-0"
                  >
                    Chi tiết sản phẩm
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create Product Modal */}
      {isModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md"
          onClick={() => setIsModalOpen(false)}
        >
          <div
            className="w-full max-w-xl glass-card-pink rounded-2xl overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-white">
                  Thêm sản phẩm mới
                </h2>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Dữ liệu này sẽ dùng cho AI viết bài đa kênh & Chatbot chốt đơn.
                </p>
              </div>
              <button
                onClick={() => setIsModalOpen(false)}
                className="p-2 rounded-xl bg-white/[0.05] hover:bg-white/10 text-zinc-400 hover:text-white transition-colors"
                aria-label="Đóng"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={handleCreate}
              className="p-6 space-y-4 max-h-[80vh] overflow-y-auto"
            >
              {/* Source & Product URL + TikTok Shop Scanner */}
              <div className="rounded-xl bg-black/50 border border-pink-500/30 p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="flex items-center gap-1.5 text-xs font-semibold text-pink-300">
                    <Link2 className="w-3.5 h-3.5" />
                    Nguồn & Link sản phẩm
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      Object.keys(SOURCE_META) as ProductSource[]
                    ).map((src) => (
                      <button
                        key={src}
                        type="button"
                        onClick={() => setSource(src)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors ${
                          source === src
                            ? "bg-pink-500/25 border-pink-400 text-pink-100"
                            : "bg-zinc-950 border-white/10 text-zinc-400 hover:text-zinc-200"
                        }`}
                      >
                        {SOURCE_META[src].label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex gap-2">
                  <input
                    value={productUrl}
                    onChange={(e) => {
                      const val = e.target.value;
                      setProductUrl(val);
                      const detected = detectSourceFromUrl(val);
                      if (detected) setSource(detected);
                    }}
                    placeholder="Dán link sản phẩm (TikTok Shop, Shopee, Facebook, Website)..."
                    className="flex-1 rounded-xl bg-zinc-950 border border-white/10 px-3 py-2 text-xs text-white placeholder:text-zinc-600 focus:outline-none focus:border-pink-500"
                  />
                  {source === "tiktokshop" && (
                    <button
                      type="button"
                      onClick={handleImportTikTokUrl}
                      disabled={importingUrl || !productUrl.trim()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-pink-500/20 hover:bg-pink-500/30 border border-pink-500/40 text-pink-200 text-xs font-semibold disabled:opacity-50 shrink-0"
                    >
                      {importingUrl ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5" />
                      )}
                      {importingUrl ? "Đang quét..." : "Quét TikTok"}
                    </button>
                  )}
                </div>
                {importMsg && (
                  <p className="text-[11px] text-pink-200/90">{importMsg}</p>
                )}
                {importedImages.length > 0 && (
                  <div className="flex gap-2 overflow-x-auto pt-1">
                    {importedImages.slice(0, 5).map((img, i) => (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        key={i}
                        src={img}
                        alt={`Preview ${i + 1}`}
                        className="w-12 h-12 rounded-lg object-cover border border-white/15 shrink-0"
                      />
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Tên sản phẩm *
                  </label>
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="VD: Máy hút bụi mini cầm tay"
                    required
                    autoFocus
                    className="w-full rounded-xl bg-black/60 border border-white/10 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-pink-500 focus:ring-2 focus:ring-pink-500/25"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Ngành hàng
                  </label>
                  <input
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    placeholder="VD: Gia dụng"
                    className="w-full rounded-xl bg-black/60 border border-white/10 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-pink-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Giá bán (VNĐ)
                  </label>
                  <input
                    type="number"
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    placeholder="VD: 199000"
                    className="w-full rounded-xl bg-black/60 border border-white/10 px-3.5 py-2 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-pink-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Giá gốc (tùy chọn)
                  </label>
                  <input
                    type="number"
                    value={compareAtPrice}
                    onChange={(e) => setCompareAtPrice(e.target.value)}
                    placeholder="Để trống"
                    className="w-full rounded-xl bg-black/60 border border-white/10 px-3.5 py-2 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-pink-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Tồn kho (tùy chọn)
                  </label>
                  <input
                    type="number"
                    value={stockQty}
                    onChange={(e) => setStockQty(e.target.value)}
                    placeholder="Bỏ trống nếu Aff"
                    className="w-full rounded-xl bg-black/60 border border-white/10 px-3.5 py-2 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-pink-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Mô tả ngắn
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Công dụng chính, chất liệu, đối tượng phù hợp..."
                  className="w-full rounded-xl bg-black/60 border border-white/10 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-pink-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Điểm nổi bật USP (mỗi dòng 1 ý)
                </label>
                <textarea
                  rows={3}
                  value={uspText}
                  onChange={(e) => setUspText(e.target.value)}
                  placeholder={"Bảo hành 1 đổi 1 trong 30 ngày\nThiết kế gọn nhẹ dễ mang theo"}
                  className="w-full rounded-xl bg-black/60 border border-white/10 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-pink-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Chính sách giao hàng (tùy chọn)
                </label>
                <input
                  value={shippingPolicy}
                  onChange={(e) => setShippingPolicy(e.target.value)}
                  placeholder="VD: Freeship đơn từ 300k, giao 2-4 ngày toàn quốc..."
                  className="w-full rounded-xl bg-black/60 border border-white/10 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-pink-500"
                />
              </div>

              <div className="pt-3 border-t border-white/10 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl bg-white/[0.05] hover:bg-white/10 border border-white/10 text-zinc-300 text-xs font-medium"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl btn-pink-glow text-white text-xs font-semibold disabled:opacity-50"
                >
                  <Plus className="w-4 h-4" />
                  {submitting ? "Đang lưu..." : "Lưu sản phẩm"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

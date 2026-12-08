'use client'

import Link from 'next/link'
import {useCallback, useEffect, useMemo, useState} from 'react'
import {CheckCircle2, ExternalLink, Film, Package, Play, Plus, RefreshCw, Search, Trash2, X} from 'lucide-react'
import {StudioHeader} from '@/components/layout/StudioHeader'
import {LoadingDots, LoadingState} from '@/components/ui/LoadingState'
import type {ProductLibraryRecord} from '@/lib/ops/products'

type ProductResponse = {
  storageMode: 'supabase' | 'local'
  products: ProductLibraryRecord[]
}

const statusLabel: Record<ProductLibraryRecord['latestStatus'], string> = {
  analyzed: 'Đã phân tích',
  voiced: 'Đã tạo giọng',
  ai_video_ready: 'Có Video AI',
  rendered: 'Đã xuất MP4',
  published: 'Đã đăng TikTok',
  failed: 'Gặp lỗi',
}

const formatVnd = (value: number | null) =>
  value == null ? 'Chưa có giá' : `${Math.round(value).toLocaleString('vi-VN')}đ`

const formatDate = (value: string) =>
  new Date(value).toLocaleDateString('vi-VN', {day: '2-digit', month: '2-digit', year: 'numeric'})

export default function ProductsPage() {
  const [data, setData] = useState<ProductResponse | null>(null)
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [showAddProduct, setShowAddProduct] = useState(false)
  const [newProductUrl, setNewProductUrl] = useState('')
  const [addMode, setAddMode] = useState<'link' | 'manual'>('link')
  const [manualName, setManualName] = useState('')
  const [manualPrice, setManualPrice] = useState('')
  const [manualCategory, setManualCategory] = useState('home')
  const [manualImageUrl, setManualImageUrl] = useState('')
  const [addingProduct, setAddingProduct] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [addProductError, setAddProductError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const response = await fetch('/api/products', {cache: 'no-store'})
      if (!response.ok) throw new Error('Không thể tải thư viện sản phẩm.')
      setData((await response.json()) as ProductResponse)
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Không thể tải thư viện sản phẩm.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0)
    return () => window.clearTimeout(timer)
  }, [load])

  const handleAddProduct = async () => {
    if (addMode === 'link' && !newProductUrl.trim()) return
    if (addMode === 'manual' && !manualName.trim()) return
    setAddingProduct(true)
    setAddProductError(null)
    try {
      let product: {name: string; category?: string; price?: number; productUrl?: string | null; shopProductId?: string | null; assets?: Array<{url?: string; isPrimary?: boolean}>}
      if (addMode === 'manual') {
        product = {name: manualName.trim(), category: manualCategory, price: manualPrice ? Number(manualPrice) : undefined,
          productUrl: null, shopProductId: null, assets: manualImageUrl.trim() ? [{url: manualImageUrl.trim()}] : []}
      } else {
      const imported = await fetch('/api/products/import-url', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({url: newProductUrl.trim()}),
      })
      const importedData = await imported.json()
      if (!imported.ok || !importedData.product?.name) {
        throw new Error(importedData.message || 'Không lấy được thông tin sản phẩm từ link.')
      }
      product = importedData.product
      }
      const saved = await fetch('/api/products', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          productName: product.name,
          category: product.category || 'home',
          priceVnd: product.price ? Number(product.price) : null,
          productUrl: addMode === 'manual' ? null : newProductUrl.trim(),
          shopProductId: product.shopProductId || null,
          thumbnailUrl: product.assets?.find((asset: {url?: string; isPrimary?: boolean}) => asset.isPrimary)?.url || product.assets?.[0]?.url || null,
        }),
      })
      if (!saved.ok) throw new Error((await saved.json()).error || 'Không thể lưu sản phẩm.')
      setNewProductUrl('')
      setManualName('')
      setManualPrice('')
      setManualImageUrl('')
      setShowAddProduct(false)
      await load()
    } catch (addError) {
      setAddProductError(addError instanceof Error ? addError.message : 'Không thể thêm sản phẩm.')
    } finally {
      setAddingProduct(false)
    }
  }

  const handleDeleteProduct = async (catalogId: string, productName: string) => {
    if (!window.confirm(`Xóa sản phẩm "${productName}" khỏi thư viện? (Lịch sử video cũ vẫn được giữ lại.)`)) {
      return
    }
    setDeletingId(catalogId)
    try {
      const response = await fetch(`/api/products?id=${encodeURIComponent(catalogId)}`, {
        method: 'DELETE',
      })
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}))
        throw new Error(payload.error || 'Không thể xóa sản phẩm.')
      }
      await load()
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : 'Không thể xóa sản phẩm.')
    } finally {
      setDeletingId(null)
    }
  }

  const products = useMemo(() => {
    const normalized = query.trim().toLowerCase()
    if (!normalized) return data?.products || []
    return (data?.products || []).filter((product) =>
      [product.productName, product.category, product.productUrl || '']
        .join(' ')
        .toLowerCase()
        .includes(normalized),
    )
  }, [data, query])

  return (
    <main className="min-h-screen bg-neutral-950 text-neutral-100 p-4 md:p-8 font-sans">
      <div className="max-w-6xl mx-auto space-y-8">
        <StudioHeader
          active="products"
          title="Sản phẩm"
          subtitle="Quản lý sản phẩm và xem video đã tạo cho từng sản phẩm"
        >
            <button
              type="button"
              onClick={() => { setShowAddProduct(true); setAddProductError(null) }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white transition"
            >
              <Plus className="w-3.5 h-3.5" /> Thêm sản phẩm
            </button>
            <button
              type="button"
              onClick={() => void load()}
              disabled={loading}
              aria-label="Làm mới thư viện sản phẩm"
              className="p-2 rounded-xl bg-neutral-900 border border-neutral-800 text-neutral-300 hover:bg-neutral-800 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
        </StudioHeader>

        <section className="grid grid-cols-3 gap-2 sm:gap-4">
          <div className="p-3 sm:p-5 rounded-2xl bg-neutral-900/70 border border-neutral-800">
            <p className="text-xs text-neutral-400">Sản phẩm đã xử lý</p>
            <p className="text-2xl sm:text-3xl font-bold text-white mt-2">{data?.products.length || 0}</p>
          </div>
          <div className="p-3 sm:p-5 rounded-2xl bg-neutral-900/70 border border-neutral-800">
            <p className="text-xs text-neutral-400">Tổng phiên sản xuất</p>
            <p className="text-2xl sm:text-3xl font-bold text-white mt-2">
              {(data?.products || []).reduce((sum, product) => sum + product.projectCount, 0)}
            </p>
          </div>
          <div className="p-3 sm:p-5 rounded-2xl bg-neutral-900/70 border border-neutral-800">
            <p className="text-xs text-neutral-400">Đã xuất MP4</p>
            <p className="text-2xl sm:text-3xl font-bold text-emerald-300 mt-2">
              {(data?.products || []).reduce((sum, product) => sum + product.renderedCount, 0)}
            </p>
          </div>
        </section>

        <section className="rounded-2xl bg-neutral-900/70 border border-neutral-800 overflow-hidden">
          <div className="p-5 border-b border-neutral-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-white">Danh mục từ dữ liệu thực tế</h2>
              <p className="text-xs text-neutral-400 mt-0.5">
                Nguồn lưu trữ: {data?.storageMode === 'supabase' ? 'Supabase PostgreSQL' : 'Lưu cục bộ'}
              </p>
            </div>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Tìm sản phẩm..."
                className="bg-neutral-950 border border-neutral-800 rounded-xl pl-8 pr-3 py-2 text-xs text-white placeholder:text-neutral-500 focus:outline-none focus:border-rose-500 w-56"
              />
            </div>
          </div>

          {loading ? (
            <LoadingState label="Đang tải thư viện sản phẩm..." />
          ) : error ? (
            <div className="p-12 text-center space-y-3">
              <p className="text-sm text-rose-300">{error}</p>
              <button type="button" onClick={() => void load()} className="text-xs text-white underline">
                Thử lại
              </button>
            </div>
          ) : products.length === 0 ? (
            <div className="p-12 text-center space-y-3">
              <Package className="w-8 h-8 text-neutral-600 mx-auto" />
              <p className="text-sm font-medium text-neutral-300">Chưa có sản phẩm được lưu</p>
              <p className="text-xs text-neutral-500">Hãy chạy một sản phẩm thật trong Studio trước.</p>
              <Link href="/create" className="inline-flex px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white">
                Mở Vipee Studio
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 p-4 md:p-5">
              {products.map((product) => (
                <article key={product.key} className="rounded-2xl bg-neutral-950/70 border border-neutral-800 overflow-hidden hover:border-neutral-700 transition">
                  <div className="flex gap-4 p-4">
                    {product.thumbnailUrl ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img src={product.thumbnailUrl} alt="" className="w-20 h-20 rounded-xl object-cover bg-neutral-950 border border-neutral-800 shrink-0" />
                    ) : (
                      <div className="w-20 h-20 rounded-xl bg-neutral-900 border border-neutral-800 flex items-center justify-center shrink-0">
                        <Package className="w-6 h-6 text-neutral-600" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="font-semibold text-white leading-snug line-clamp-2">{product.productName}</h3>
                          <p className="text-xs text-neutral-500 mt-1 uppercase tracking-wide">{product.category} • {formatVnd(product.priceVnd)}</p>
                        </div>
                        <span className="inline-flex shrink-0 items-center gap-1 px-2 py-1 rounded-full bg-neutral-900 border border-neutral-700 text-[10px] text-neutral-300">
                          {product.projectCount > 0 ? (
                            <>
                              <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                              {statusLabel[product.latestStatus]}
                            </>
                          ) : (
                            'Chưa có video'
                          )}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 border-y border-neutral-800 bg-neutral-900/40 text-center">
                    <div className="py-3 border-r border-neutral-800"><p className="text-lg font-bold text-white">{product.projectCount}</p><p className="text-[10px] text-neutral-500">Phiên tạo</p></div>
                    <div className="py-3 border-r border-neutral-800"><p className="text-lg font-bold text-emerald-300">{product.renderedCount}</p><p className="text-[10px] text-neutral-500">Video MP4</p></div>
                    <div className="py-3"><p className="text-lg font-bold text-rose-300">{product.publishedCount}</p><p className="text-[10px] text-neutral-500">Đã đăng</p></div>
                  </div>

                  <div className="p-4 space-y-3">
                    <p className="text-[11px] text-neutral-500">Cập nhật {formatDate(product.latestProjectUpdatedAt)}</p>
                    <div className="flex flex-wrap items-center gap-2">
                      <Link href={`/products/detail?${product.catalogId ? `id=${encodeURIComponent(product.catalogId)}` : `key=${encodeURIComponent(product.key)}`}`} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 text-xs font-semibold text-neutral-300 transition">
                        <Package className="w-3.5 h-3.5" /> Chi tiết sản phẩm
                      </Link>
                      <Link href={product.productUrl ? `/create?url=${encodeURIComponent(product.productUrl)}${product.catalogId ? `&productId=${encodeURIComponent(product.catalogId)}` : ''}` : product.catalogId ? `/create?productId=${encodeURIComponent(product.catalogId)}` : `/create?product=${encodeURIComponent(product.key)}`} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white transition">
                        <Plus className="w-3.5 h-3.5" /> Tạo video mới
                      </Link>
                      {product.latestVideoUrl && (
                        <a href={product.latestVideoUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 text-xs font-semibold text-emerald-300 transition">
                          <Play className="w-3.5 h-3.5" /> Xem video mới nhất
                        </a>
                      )}
                      <Link href={`/products/detail?${product.catalogId ? `id=${encodeURIComponent(product.catalogId)}` : `key=${encodeURIComponent(product.key)}`}#history`} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 text-xs font-semibold text-neutral-300 transition">
                        <Film className="w-3.5 h-3.5" /> Lịch sử phiên
                      </Link>
                      {product.productUrl && (
                        <a href={product.productUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 px-2 py-2 text-xs text-neutral-500 hover:text-white transition" title="Mở nguồn sản phẩm">
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                      {product.catalogId && (
                        <button
                          type="button"
                          disabled={deletingId === product.catalogId}
                          onClick={() => void handleDeleteProduct(product.catalogId!, product.productName)}
                          className="inline-flex items-center gap-1.5 px-2 py-2 text-xs text-neutral-500 hover:text-rose-400 transition disabled:opacity-40 cursor-pointer ml-auto"
                          title="Xóa sản phẩm khỏi thư viện"
                          aria-label={`Xóa ${product.productName}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>

      {showAddProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4" onClick={() => setShowAddProduct(false)}>
          <div className="w-full max-w-lg rounded-3xl bg-neutral-900 border border-neutral-800 p-6 space-y-5 shadow-2xl" onClick={(event) => event.stopPropagation()}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-white">Thêm sản phẩm mới</h2>
                <p className="text-xs text-neutral-400 mt-1">Chọn cách nhập phù hợp với dữ liệu bạn đang có.</p>
              </div>
              <button type="button" onClick={() => setShowAddProduct(false)} className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-neutral-800"><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-2 gap-2 rounded-xl bg-neutral-950 p-1" role="tablist" aria-label="Cách thêm sản phẩm">
              <button type="button" role="tab" aria-selected={addMode === 'link'} onClick={() => {setAddMode('link'); setAddProductError(null)}} className={`rounded-lg px-3 py-2 text-xs font-semibold ${addMode === 'link' ? 'bg-rose-600 text-white' : 'text-neutral-400 hover:text-white'}`}>Từ link TikTok Shop</button>
              <button type="button" role="tab" aria-selected={addMode === 'manual'} onClick={() => {setAddMode('manual'); setAddProductError(null)}} className={`rounded-lg px-3 py-2 text-xs font-semibold ${addMode === 'manual' ? 'bg-rose-600 text-white' : 'text-neutral-400 hover:text-white'}`}>Nhập thủ công</button>
            </div>
            {addMode === 'link' ? <label className="block space-y-2">
              <span className="text-xs font-semibold text-neutral-300">Link sản phẩm TikTok Shop</span>
              <input value={newProductUrl} onChange={(event) => setNewProductUrl(event.target.value)} placeholder="https://www.tiktok.com/view/product/..." className="w-full rounded-xl bg-neutral-950 border border-neutral-800 px-3 py-3 text-sm text-white placeholder:text-neutral-600 focus:outline-none focus:border-rose-500" autoFocus />
            </label> : <div className="space-y-3">
              <label className="block space-y-1"><span className="text-xs font-semibold text-neutral-300">Tên sản phẩm *</span><input value={manualName} onChange={(event) => setManualName(event.target.value)} maxLength={180} autoFocus placeholder="VD: Nồi cơm điện Fujihome RC10ALS" className="w-full rounded-xl bg-neutral-950 border border-neutral-800 px-3 py-2.5 text-sm text-white" /></label>
              <div className="grid grid-cols-2 gap-3"><label className="block space-y-1"><span className="text-xs font-semibold text-neutral-300">Giá tham khảo (đ)</span><input type="number" min="0" value={manualPrice} onChange={(event) => setManualPrice(event.target.value)} placeholder="Để trống nếu chưa rõ" className="w-full rounded-xl bg-neutral-950 border border-neutral-800 px-3 py-2.5 text-sm text-white" /></label><label className="block space-y-1"><span className="text-xs font-semibold text-neutral-300">Ngành hàng</span><select value={manualCategory} onChange={(event) => setManualCategory(event.target.value)} className="w-full rounded-xl bg-neutral-950 border border-neutral-800 px-3 py-2.5 text-sm text-white"><option value="home">Gia dụng</option><option value="fashion">Thời trang</option><option value="beauty">Làm đẹp</option><option value="tech">Công nghệ</option><option value="other">Khác</option></select></label></div>
              <label className="block space-y-1"><span className="text-xs font-semibold text-neutral-300">URL ảnh đại diện (tùy chọn)</span><input type="url" value={manualImageUrl} onChange={(event) => setManualImageUrl(event.target.value)} placeholder="https://..." className="w-full rounded-xl bg-neutral-950 border border-neutral-800 px-3 py-2.5 text-sm text-white" /></label>
              <p className="text-xs text-neutral-500">Bạn có thể tải ảnh thật lên khi bắt đầu tạo video.</p>
            </div>}
            {addProductError && <p className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/20 rounded-xl p-3">{addProductError}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowAddProduct(false)} className="px-4 py-2 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-xs font-semibold text-neutral-300">Hủy</button>
              <button type="button" disabled={addingProduct || (addMode === 'link' ? !newProductUrl.trim() : !manualName.trim())} onClick={() => void handleAddProduct()} className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-xs font-semibold text-white">{addingProduct ? <LoadingDots label={addMode === 'link' ? 'Đang lấy dữ liệu' : 'Đang lưu'} /> : 'Lưu sản phẩm'}</button>
            </div>
          </div>
        </div>
      )}
    </main>
  )
}

'use client'

import Link from 'next/link'
import {useCallback, useEffect, useMemo, useState} from 'react'
import {ExternalLink, Film, Package, RefreshCw, Search} from 'lucide-react'
import {StudioNavTabs} from '@/components/layout/StudioNavTabs'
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

export default function ProductsPage() {
  const [data, setData] = useState<ProductResponse | null>(null)
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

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
        <header className="border-b border-neutral-800 pb-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-rose-600/15 border border-rose-500/30 flex items-center justify-center">
              <Package className="w-5 h-5 text-rose-300" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-white">Thư viện sản phẩm</h1>
              <p className="text-sm text-neutral-400 mt-0.5">
                Dữ liệu được gom trực tiếp từ các phiên sản xuất video thật
              </p>
            </div>
          </div>
          <div className="flex w-full md:w-auto flex-col md:flex-row items-stretch md:items-center gap-2.5">
            <StudioNavTabs active="products" />
            <button
              type="button"
              onClick={() => void load()}
              disabled={loading}
              aria-label="Làm mới thư viện sản phẩm"
              className="p-2 rounded-xl bg-neutral-900 border border-neutral-800 text-neutral-300 hover:bg-neutral-800 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </header>

        <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="p-5 rounded-2xl bg-neutral-900/70 border border-neutral-800">
            <p className="text-xs text-neutral-400">Sản phẩm đã xử lý</p>
            <p className="text-3xl font-bold text-white mt-2">{data?.products.length || 0}</p>
          </div>
          <div className="p-5 rounded-2xl bg-neutral-900/70 border border-neutral-800">
            <p className="text-xs text-neutral-400">Tổng phiên sản xuất</p>
            <p className="text-3xl font-bold text-white mt-2">
              {(data?.products || []).reduce((sum, product) => sum + product.projectCount, 0)}
            </p>
          </div>
          <div className="p-5 rounded-2xl bg-neutral-900/70 border border-neutral-800">
            <p className="text-xs text-neutral-400">Đã xuất MP4</p>
            <p className="text-3xl font-bold text-emerald-300 mt-2">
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
            <div className="p-12 text-center text-sm text-neutral-400">Đang tải sản phẩm...</div>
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
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-neutral-950/70 text-neutral-400 border-b border-neutral-800">
                  <tr>
                    <th className="py-3 px-4 font-medium">Sản phẩm</th>
                    <th className="py-3 px-4 font-medium">Phiên sản xuất</th>
                    <th className="py-3 px-4 font-medium">Trạng thái mới nhất</th>
                    <th className="py-3 px-4 font-medium">Video</th>
                    <th className="py-3 px-4 font-medium text-right">Liên kết</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-800/70">
                  {products.map((product) => (
                    <tr key={product.key} className="hover:bg-neutral-800/30">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3 max-w-sm">
                          {product.thumbnailUrl ? (
                            /* eslint-disable-next-line @next/next/no-img-element */
                            <img src={product.thumbnailUrl} alt="" className="w-10 h-10 rounded-lg object-cover bg-neutral-950 border border-neutral-800" />
                          ) : (
                            <div className="w-10 h-10 rounded-lg bg-neutral-950 border border-neutral-800 flex items-center justify-center">
                              <Film className="w-4 h-4 text-neutral-600" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="font-semibold text-white truncate">{product.productName}</p>
                            <p className="text-[11px] text-neutral-500">{product.category}</p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-neutral-300">{product.projectCount}</td>
                      <td className="py-3 px-4">
                        <span className="inline-flex px-2.5 py-0.5 rounded-full bg-neutral-800 border border-neutral-700 text-neutral-300">
                          {statusLabel[product.latestStatus]}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-neutral-300">
                        {product.renderedCount} MP4
                        {product.publishedCount > 0 ? ` • ${product.publishedCount} đã đăng` : ''}
                      </td>
                      <td className="py-3 px-4 text-right space-x-3">
                        <Link href="/dashboard" className="text-rose-300 hover:text-rose-200 inline-flex items-center gap-1">
                          <Film className="w-3.5 h-3.5" /> Dự án
                        </Link>
                        {product.productUrl && (
                          <a href={product.productUrl} target="_blank" rel="noreferrer" className="text-neutral-400 hover:text-white inline-flex items-center gap-1">
                            <ExternalLink className="w-3.5 h-3.5" /> Nguồn
                          </a>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </main>
  )
}

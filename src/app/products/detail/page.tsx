'use client'

import Link from 'next/link'
import Image from 'next/image'
import {useSearchParams} from 'next/navigation'
import {Suspense} from 'react'
import {useEffect, useState} from 'react'
import {ArrowLeft, ExternalLink, FileText, Film, Hash, Pencil, Play, Sparkles} from 'lucide-react'
import {StudioHeader} from '@/components/layout/StudioHeader'
import {LoadingState} from '@/components/ui/LoadingState'
import type {ProductLibraryRecord} from '@/lib/ops/products'
import type {VideoProjectRecord} from '@/lib/ops/types'

type DetailResponse = {product: ProductLibraryRecord; projects: VideoProjectRecord[]}

const statusLabel: Record<VideoProjectRecord['status'], string> = {
  analyzed: 'Đã phân tích', voiced: 'Đã tạo giọng', ai_video_ready: 'Có Video AI',
  rendered: 'Đã xuất MP4', published: 'Đã đăng TikTok', failed: 'Gặp lỗi',
}

const formatDate = (value: string) => new Date(value).toLocaleString('vi-VN', {dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh'})
const formatVnd = (value: number | null | undefined) => value == null ? 'Chưa có giá' : `${Math.round(value).toLocaleString('vi-VN')}đ`
const formatDuration = (value: number) => `${Number(value || 0).toFixed(1)}s`

function ProductDetailLoading({label}: {label: string}) {
  return (
    <main className="min-h-screen bg-neutral-950 text-neutral-100 p-4 md:p-8 font-sans">
      <div className="max-w-6xl mx-auto space-y-6">
        <StudioHeader active="products" title="Workspace sản phẩm" subtitle="Thông tin, tài sản nội dung và lịch sử sản xuất">
          <Link href="/products" className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-neutral-900 border border-neutral-800 text-xs font-semibold text-neutral-300 hover:text-white"><ArrowLeft className="w-3.5 h-3.5" /> Thư viện</Link>
        </StudioHeader>
        <section className="grid grid-cols-1 lg:grid-cols-[1.2fr_2fr] gap-5">
          <div className="h-64 rounded-2xl bg-neutral-900/70 border border-neutral-800 animate-pulse" />
          <div className="h-64 rounded-2xl bg-neutral-900/70 border border-neutral-800 flex items-center justify-center"><LoadingState label={label} /></div>
        </section>
        <div className="h-48 rounded-2xl bg-neutral-900/70 border border-neutral-800 animate-pulse" />
      </div>
    </main>
  )
}

function ProductDetailContent() {
  const [data, setData] = useState<DetailResponse | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [hydrated, setHydrated] = useState(false)
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [editError, setEditError] = useState<string | null>(null)
  const [draft, setDraft] = useState({productName: '', priceVnd: '', productUrl: '', thumbnailUrl: ''})
  const searchParams = useSearchParams()
  const queryId = searchParams.get('id')
  const queryKey = searchParams.get('key')

  useEffect(() => {
    // The page reads a client URL query, so wait one paint before rendering its data-dependent tree.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setHydrated(true)
  }, [])

  useEffect(() => {
    const load = async () => {
      try {
        let key = queryKey
        if (!key && !queryId) {
          const libraryResponse = await fetch('/api/products', {cache: 'no-store'})
          const library = await libraryResponse.json() as {products?: Array<{key?: string}>}
          key = library.products?.[0]?.key || null
        }
        if (!key && !queryId) throw new Error('Chưa có sản phẩm trong thư viện.')
        const response = await fetch(`/api/products/detail?${queryId ? `id=${encodeURIComponent(queryId)}` : `key=${encodeURIComponent(key!)}`}`, {cache: 'no-store'})
        const payload = await response.json()
        if (!response.ok) throw new Error(payload.error || 'Không thể tải sản phẩm.')
        setData(payload as DetailResponse)
      } catch (loadError) {
        setError(loadError instanceof Error ? loadError.message : 'Không thể tải sản phẩm.')
      }
    }
    void load()
  }, [queryId, queryKey])

  if (!hydrated) return <ProductDetailLoading label="Đang mở workspace sản phẩm..." />
  if (error) return <main className="min-h-screen bg-neutral-950 text-neutral-100 p-4 md:p-8"><div className="max-w-6xl mx-auto space-y-8"><StudioHeader active="products" title="Workspace sản phẩm" subtitle="Thông tin, tài sản nội dung và lịch sử sản xuất"><Link href="/products" className="px-3 py-2 rounded-xl bg-neutral-900 border border-neutral-800 text-xs">← Thư viện</Link></StudioHeader><div role="alert" className="rounded-2xl border border-rose-500/30 bg-neutral-900 p-8 text-center space-y-4"><p className="text-rose-300">{error}</p><button type="button" onClick={() => window.location.reload()} className="px-4 py-2 rounded-xl bg-rose-600 text-sm font-semibold text-white">Thử lại</button></div></div></main>
  if (!data) return <ProductDetailLoading label="Đang tải workspace sản phẩm..." />

  const {product, projects} = data
  const latestProject = projects[0]
  const startEditing = () => {
    setDraft({productName: product.productName, priceVnd: product.priceVnd == null ? '' : String(product.priceVnd), productUrl: product.productUrl || '', thumbnailUrl: product.thumbnailUrl || ''})
    setEditError(null)
    setEditing(true)
  }
  const saveProduct = async () => {
    if (!product.catalogId) return
    setSaving(true)
    setEditError(null)
    try {
      const response = await fetch('/api/products', {method: 'PATCH', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({
        id: product.catalogId, productName: draft.productName.trim(), category: product.category,
        priceVnd: draft.priceVnd.trim() ? Number(draft.priceVnd) : null,
        productUrl: draft.productUrl.trim() || null,
        thumbnailUrl: draft.thumbnailUrl.trim() || null,
      })})
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Không thể lưu sản phẩm.')
      setData((previous) => previous ? {...previous, product: {...previous.product,
        productName: result.product.productName, priceVnd: result.product.priceVnd,
        productUrl: result.product.productUrl,
        thumbnailUrl: result.product.thumbnailUrl,
      }} : previous)
      setEditing(false)
    } catch (saveError) {
      setEditError(saveError instanceof Error ? saveError.message : 'Không thể lưu sản phẩm.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <main suppressHydrationWarning className="min-h-screen bg-neutral-950 text-neutral-100 p-4 md:p-8 font-sans">
      <div className="max-w-6xl mx-auto space-y-6">
        <StudioHeader active="products" title="Workspace sản phẩm" subtitle="Thông tin, tài sản nội dung và lịch sử sản xuất">
          <Link href="/products" className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-neutral-900 border border-neutral-800 text-xs font-semibold text-neutral-300 hover:text-white"><ArrowLeft className="w-3.5 h-3.5" /> Thư viện</Link>
          <Link href={product.productUrl ? `/create?url=${encodeURIComponent(product.productUrl)}${product.catalogId ? `&productId=${encodeURIComponent(product.catalogId)}` : ''}` : product.catalogId ? `/create?productId=${encodeURIComponent(product.catalogId)}` : `/create?product=${encodeURIComponent(product.key)}`} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white"><Sparkles className="w-3.5 h-3.5" /> Tạo video mới</Link>
        </StudioHeader>

        <section className="grid grid-cols-1 lg:grid-cols-[1.2fr_2fr] gap-5">
          <div className="rounded-2xl bg-neutral-900/70 border border-neutral-800 p-5">
            <div className="flex gap-4">
              {product.thumbnailUrl ? <Image src={product.thumbnailUrl} alt="" width={96} height={96} unoptimized className="w-24 h-24 rounded-2xl object-cover border border-neutral-800" /> : <div className="w-24 h-24 rounded-2xl bg-neutral-950 border border-neutral-800" />}
              <div className="min-w-0"><h2 className="text-lg font-bold text-white leading-snug">{product.productName}</h2><p className="text-xs text-neutral-500 mt-2 uppercase">{product.category} · {formatVnd(product.priceVnd)}</p></div>
            </div>
            <div className="grid grid-cols-3 gap-2 mt-5 text-center"><div className="rounded-xl bg-neutral-950 p-3"><b className="text-xl">{product.projectCount}</b><p className="text-[10px] text-neutral-500">Phiên tạo</p></div><div className="rounded-xl bg-neutral-950 p-3"><b className="text-xl text-emerald-300">{product.renderedCount}</b><p className="text-[10px] text-neutral-500">MP4</p></div><div className="rounded-xl bg-neutral-950 p-3"><b className="text-xl text-rose-300">{product.publishedCount}</b><p className="text-[10px] text-neutral-500">Đã đăng</p></div></div>
            {product.catalogId && <div className="mt-5">
              {editing ? <div className="space-y-3 rounded-xl border border-neutral-700 bg-neutral-950 p-4">
                <label className="block text-xs text-neutral-400">Tên sản phẩm<input value={draft.productName} onChange={(event) => setDraft({...draft, productName: event.target.value})} className="mt-1 w-full rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm text-white" /></label>
                <label className="block text-xs text-neutral-400">Giá bán (VND)<input type="number" min="0" value={draft.priceVnd} onChange={(event) => setDraft({...draft, priceVnd: event.target.value})} className="mt-1 w-full rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm text-white" /></label>
                <label className="block text-xs text-neutral-400">Link chia sẻ TikTok Shop<input type="url" value={draft.productUrl} onChange={(event) => setDraft({...draft, productUrl: event.target.value})} className="mt-1 w-full rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm text-white" /></label>
                <p className="text-xs text-neutral-500">Dán link chia sẻ đầy đủ từ TikTok để giữ thông tin đính kèm trong link.</p>
                <label className="block text-xs text-neutral-400">URL ảnh sản phẩm<input type="url" value={draft.thumbnailUrl} onChange={(event) => setDraft({...draft, thumbnailUrl: event.target.value})} className="mt-1 w-full rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm text-white" /></label>
                {editError && <p role="alert" className="text-xs text-rose-300">{editError}</p>}
                <div className="flex gap-2"><button type="button" onClick={() => void saveProduct()} disabled={saving} className="rounded-lg bg-rose-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">{saving ? 'Đang lưu...' : 'Lưu thay đổi'}</button><button type="button" onClick={() => setEditing(false)} disabled={saving} className="rounded-lg border border-neutral-700 px-3 py-2 text-xs text-neutral-300">Hủy</button></div>
              </div> : <button type="button" onClick={startEditing} className="inline-flex items-center gap-1.5 text-xs text-neutral-400 hover:text-white"><Pencil className="h-3.5 w-3.5" /> Chỉnh sửa thông tin</button>}
            </div>}
            {product.productUrl && <a href={product.productUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 mt-5 text-xs text-neutral-400 hover:text-white"><ExternalLink className="w-3.5 h-3.5" /> Mở nguồn sản phẩm</a>}
          </div>

          <div className="rounded-2xl bg-neutral-900/70 border border-neutral-800 p-5 space-y-4">
            <h2 className="font-bold text-white">Tóm tắt nội dung gần nhất</h2>
            {latestProject ? <><div className="flex flex-wrap gap-2 text-xs"><span className="px-2 py-1 rounded-full bg-neutral-950 border border-neutral-800">{statusLabel[latestProject.status]}</span><span className="px-2 py-1 rounded-full bg-neutral-950 border border-neutral-800">{formatDuration(latestProject.durationSec)} · {latestProject.sceneCount} cảnh</span><span className="px-2 py-1 rounded-full bg-neutral-950 border border-neutral-800">{formatDate(latestProject.updatedAt)}</span></div><p className="text-sm text-neutral-300 leading-relaxed">{latestProject.caption || 'Chưa có caption được lưu cho phiên gần nhất.'}</p><div className="flex flex-wrap gap-2">{latestProject.hashtags.map((tag) => <span key={tag} className="inline-flex items-center gap-1 text-xs text-rose-200 bg-rose-500/10 rounded-full px-2 py-1"><Hash className="w-3 h-3" />{tag.replace(/^#/, '')}</span>)}</div></> : <p className="text-sm text-neutral-500">Sản phẩm chưa có phiên sản xuất. Hãy tạo video đầu tiên.</p>}
          </div>
        </section>

        <section id="history" className="scroll-mt-6 rounded-2xl bg-neutral-900/70 border border-neutral-800 overflow-hidden">
          <div className="p-5 border-b border-neutral-800"><h2 className="font-bold text-white">Lịch sử phiên sản xuất</h2><p className="text-xs text-neutral-500 mt-1">Theo dõi các phiên bản nội dung đã tạo cho sản phẩm này.</p></div>
          {projects.length === 0 ? <div className="p-10 text-center text-sm text-neutral-500">Chưa có lịch sử video.</div> : <div className="divide-y divide-neutral-800">{projects.map((project) => <article key={project.id} className="p-5 flex flex-col lg:flex-row lg:items-center gap-4"><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><span className="text-sm font-semibold text-white">{formatDate(project.updatedAt)}</span><span className="text-[10px] px-2 py-1 rounded-full bg-neutral-950 border border-neutral-800 text-neutral-300">{statusLabel[project.status]}</span></div><p className="text-xs text-neutral-500 mt-2">{formatDuration(project.durationSec)} · {project.sceneCount} cảnh · {project.voiceProvider}</p><p className="text-sm text-neutral-300 mt-3 line-clamp-2">{project.caption || 'Chưa có caption.'}</p></div><div className="flex flex-wrap gap-2 shrink-0">{project.videoUrl && <a href={project.videoUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs font-semibold text-emerald-300"><Play className="w-3.5 h-3.5" /> Xem MP4</a>}<Link href={`/dashboard?project=${encodeURIComponent(project.id)}`} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-neutral-950 border border-neutral-800 text-xs font-semibold text-neutral-300"><Film className="w-3.5 h-3.5" /> Dashboard</Link></div></article>)}</div>}
        </section>

        <section className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="rounded-2xl bg-neutral-900/70 border border-neutral-800 p-5"><h2 className="flex items-center gap-2 font-bold text-white"><FileText className="w-4 h-4 text-rose-400" /> Kịch bản & cảnh quay</h2><p className="text-xs text-neutral-500 mt-2">{latestProject?.storyboardScenes?.length || 0} cảnh được lưu trong phiên gần nhất.</p>{latestProject?.storyboardScenes?.slice(0, 4).map((scene, index) => <div key={scene.id} className="mt-3 rounded-xl bg-neutral-950 p-3"><p className="text-xs font-semibold text-white">{index + 1}. {scene.headline}</p><p className="text-[11px] text-neutral-500 mt-1">{scene.duration}s · {scene.voice}</p></div>)}</div>
          <div className="rounded-2xl bg-neutral-900/70 border border-neutral-800 p-5"><h2 className="flex items-center gap-2 font-bold text-white"><Film className="w-4 h-4 text-emerald-400" /> Trạng thái vận hành</h2><div className="mt-4 space-y-3 text-sm">{[['Thông tin sản phẩm', true], ['Tài sản media thật', Boolean(product.thumbnailUrl)], ['Đã có phiên sản xuất', product.projectCount > 0], ['Đã xuất MP4', product.renderedCount > 0], ['Đã đăng TikTok', product.publishedCount > 0]].map(([label, done]) => <div key={String(label)} className="flex items-center justify-between border-b border-neutral-800 pb-3"><span className="text-neutral-300">{label}</span><span className={done ? 'text-emerald-300' : 'text-neutral-600'}>{done ? 'Hoàn tất' : 'Chưa có'}</span></div>)}</div></div>
        </section>
      </div>
    </main>
  )
}

export default function ProductDetailPage() {
  return (
    <Suspense fallback={<ProductDetailLoading label="Đang mở workspace sản phẩm..." />}>
      <ProductDetailContent />
    </Suspense>
  )
}

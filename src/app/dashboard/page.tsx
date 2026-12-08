'use client'

import React, {useCallback, useEffect, useMemo, useState} from 'react'
import Link from 'next/link'
import {
  Activity,
  CheckCircle2,
  Clock,
  Coins,
  Copy,
  Database,
  Download,
  ExternalLink,
  Film,
  Play,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  AlertTriangle,
  X,
} from 'lucide-react'
import type {
  DashboardSnapshot,
  ProjectStatus,
  VideoProjectRecord,
} from '@/lib/ops/types'
import {mergeWithLocalFallback, removeLocalProject} from '@/lib/ops/client'
import {useToast} from '@/components/ui/Toast'
import {StudioHeader} from '@/components/layout/StudioHeader'

const STATUS_LABEL: Record<ProjectStatus, {text: string; tone: string}> = {
  analyzed: {
    text: 'Đã phân tích',
    tone: 'bg-neutral-800 text-neutral-300 border-neutral-700',
  },
  voiced: {
    text: 'Đã tạo giọng',
    tone: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  },
  ai_video_ready: {
    text: 'Có Video AI',
    tone: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  },
  rendered: {
    text: 'Đã xuất MP4',
    tone: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  },
  published: {
    text: 'Đã đăng TikTok',
    tone: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
  },
  failed: {
    text: 'Gặp lỗi',
    tone: 'bg-red-500/15 text-red-300 border-red-500/30',
  },
}

const formatDuration = (ms: number) => {
  if (!ms) return '—'
  if (ms < 1000) return `${ms}ms`
  return `${(ms / 1000).toFixed(1)}s`
}

const formatVnd = (amount: number) => `${Math.round(amount).toLocaleString('vi-VN')}đ`

const formatTime = (iso: string) => {
  try {
    return new Date(iso).toLocaleString('vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
      day: '2-digit',
      month: '2-digit',
    })
  } catch {
    return iso
  }
}

export default function DashboardPage() {
  const [snapshot, setSnapshot] = useState<DashboardSnapshot | null>(null)
  const [loading, setLoading] = useState(true)
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | ProjectStatus>('all')
  const [selectedProject, setSelectedProject] = useState<VideoProjectRecord | null>(null)
  const [copiedProjectId, setCopiedProjectId] = useState<string | null>(null)
  const [showSchemaHint, setShowSchemaHint] = useState(false)
  const toast = useToast()

  const loadDashboard = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch('/api/ops/dashboard', {cache: 'no-store'})
      if (!res.ok) throw new Error('Không thể tải dữ liệu vận hành.')
      const serverData = (await res.json()) as DashboardSnapshot
      setSnapshot(mergeWithLocalFallback(serverData))
    } catch (error) {
      toast.error(
        'Lỗi tải Dashboard',
        error instanceof Error ? error.message : 'Vui lòng thử lại.',
      )
    } finally {
      setLoading(false)
    }
  }, [toast])

  useEffect(() => {
    const timer = window.setTimeout(() => void loadDashboard(), 0)
    return () => window.clearTimeout(timer)
  }, [loadDashboard])

  useEffect(() => {
    const projectId = new URLSearchParams(window.location.search).get('project')
    if (!projectId || !snapshot) return
    const project = snapshot.projects.find((item) => item.id === projectId)
    if (project) {
      const timer = window.setTimeout(() => setSelectedProject(project), 0)
      return () => window.clearTimeout(timer)
    }
  }, [snapshot])

  const filteredProjects = useMemo(() => {
    const list = snapshot?.projects || []
    return list.filter((p) => {
      if (statusFilter !== 'all' && p.status !== statusFilter) return false
      if (query.trim()) {
        const q = query.trim().toLowerCase()
        return (
          p.productName.toLowerCase().includes(q) ||
          (p.caption || '').toLowerCase().includes(q)
        )
      }
      return true
    })
  }, [snapshot, statusFilter, query])

  const handleDelete = async (id: string) => {
    try {
      await fetch(`/api/ops/projects?id=${encodeURIComponent(id)}`, {method: 'DELETE'})
      removeLocalProject(id)
      if (selectedProject?.id === id) setSelectedProject(null)
      toast.info('Đã xóa dự án', 'Bản ghi đã được xóa khỏi danh sách.')
      await loadDashboard()
    } catch {
      toast.error('Không thể xóa', 'Vui lòng thử lại.')
    }
  }

  const handleCopyCaption = async (project: VideoProjectRecord) => {
    const text = [project.caption || '', (project.hashtags || []).join(' ')]
      .filter(Boolean)
      .join(' ')
      .trim()
    if (!text) return
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text)
      } else {
        const textarea = document.createElement('textarea')
        textarea.value = text
        textarea.style.position = 'fixed'
        textarea.style.opacity = '0'
        document.body.appendChild(textarea)
        textarea.select()
        document.execCommand('copy')
        document.body.removeChild(textarea)
      }
      setCopiedProjectId(project.id)
      window.setTimeout(() => {
        setCopiedProjectId((current) => (current === project.id ? null : current))
      }, 2000)
      toast.success('Đã sao chép caption', 'Sẵn sàng dán khi đăng lên TikTok.')
    } catch {
      toast.error('Không sao chép được', 'Hãy chọn và copy thủ công.')
    }
  }

  const handleExportExcel = () => {
    if (!filteredProjects.length) return
    const escapeXml = (val: unknown) =>
      String(val ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;')

    const columns: Array<{label: string; width: number}> = [
      {label: 'Mã dự án', width: 150},
      {label: 'Tên sản phẩm', width: 280},
      {label: 'Trạng thái', width: 110},
      {label: 'Giọng đọc', width: 100},
      {label: 'Số cảnh', width: 70},
      {label: 'Thời lượng (s)', width: 95},
      {label: 'Chi phí (VND)', width: 100},
      {label: 'Link video MP4', width: 240},
      {label: 'Link sản phẩm', width: 240},
      {label: 'Cập nhật', width: 120},
    ]

    const headerCells = columns
      .map(
        (c) =>
          `<Cell ss:StyleID="Header"><Data ss:Type="String">${escapeXml(c.label)}</Data></Cell>`,
      )
      .join('')

    const dataRows = filteredProjects
      .map((p) => {
        const cells: Array<{type: 'String' | 'Number'; value: string | number}> = [
          {type: 'String', value: p.id},
          {type: 'String', value: p.productName},
          {type: 'String', value: STATUS_LABEL[p.status]?.text || p.status},
          {type: 'String', value: p.voiceProvider},
          {type: 'Number', value: p.sceneCount || 0},
          {type: 'Number', value: Number(p.durationSec.toFixed(1))},
          {type: 'Number', value: p.estimatedCostVnd || 0},
          {type: 'String', value: p.videoUrl || ''},
          {type: 'String', value: p.productUrl || ''},
          {type: 'String', value: formatTime(p.updatedAt)},
        ]
        return `<Row>${cells
          .map(
            (cell) =>
              `<Cell ss:StyleID="Cell"><Data ss:Type="${cell.type}">${escapeXml(cell.value)}</Data></Cell>`,
          )
          .join('')}</Row>`
      })
      .join('\n')

    const colDefs = columns
      .map((c) => `<Column ss:AutoFitWidth="0" ss:Width="${c.width}"/>`)
      .join('')

    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
  xmlns:o="urn:schemas-microsoft-com:office:office"
  xmlns:x="urn:schemas-microsoft-com:office:excel"
  xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
  <Styles>
    <Style ss:ID="Header">
      <Font ss:Bold="1" ss:Color="#FFFFFF" ss:Size="11"/>
      <Interior ss:Color="#1F2937" ss:Pattern="Solid"/>
      <Alignment ss:Vertical="Center"/>
    </Style>
    <Style ss:ID="Cell">
      <Font ss:Size="10"/>
      <Alignment ss:Vertical="Center"/>
    </Style>
  </Styles>
  <Worksheet ss:Name="Vipee Projects">
    <Table>
      ${colDefs}
      <Row ss:Height="24">${headerCells}</Row>
      ${dataRows}
    </Table>
  </Worksheet>
</Workbook>`

    const blob = new Blob([xml], {type: 'application/vnd.ms-excel;charset=utf-8'})
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `vipee-projects-${new Date().toISOString().slice(0, 10)}.xls`
    a.click()
    URL.revokeObjectURL(url)
    toast.success('Đã xuất file Excel', 'Mở bằng WPS Office / Excel sẽ chia cột chuẩn.')
  }

  return (
    <div className="min-h-screen bg-neutral-950 text-neutral-100 p-4 md:p-8 font-sans">
      <div className="max-w-6xl mx-auto space-y-8">
        {/* Top Header */}
        <StudioHeader
          active="dashboard"
          title="Dashboard"
          subtitle="Theo dõi video, hiệu năng API và chi phí dịch vụ"
        >
            <button
              type="button"
              onClick={() => setShowSchemaHint((prev) => !prev)}
              className={`px-3 py-2 rounded-xl text-xs font-medium border flex items-center gap-1.5 cursor-pointer transition ${
                snapshot?.storageMode === 'supabase'
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                  : 'bg-neutral-900 border-neutral-800 text-neutral-300 hover:border-neutral-700'
              }`}
            >
              <Database className="w-3.5 h-3.5" />
              {snapshot?.storageMode === 'supabase'
                ? 'Supabase PostgreSQL'
                : 'Lưu cục bộ'}
            </button>

            <button
              type="button"
              onClick={() => void loadDashboard()}
              disabled={loading}
              title="Làm mới dữ liệu"
              className="p-2 rounded-xl text-xs font-medium bg-neutral-900 border border-neutral-800 hover:bg-neutral-800 text-neutral-300 flex items-center justify-center cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
        </StudioHeader>

        {showSchemaHint && (
          <div className="p-4 rounded-2xl bg-neutral-900/90 border border-neutral-800 text-xs text-neutral-300 space-y-2">
            <div className="flex items-center justify-between">
              <strong className="text-white">
                Kết nối Supabase PostgreSQL (3 bảng quan hệ + 2 SQL Views)
              </strong>
              <button
                type="button"
                onClick={() => setShowSchemaHint(false)}
                className="text-neutral-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-neutral-400 leading-relaxed">
              1. Mở <strong>Supabase SQL Editor</strong> và chạy file{' '}
              <code className="px-1.5 py-0.5 rounded bg-neutral-950 text-rose-300">
                supabase/schema.sql
              </code>{' '}
              để tạo 3 bảng <code>products</code>, <code>video_projects</code>,{' '}
              <code>api_usage_logs</code> cùng 2 view báo cáo.
            </p>
            <p className="text-neutral-400 leading-relaxed">
              2. Thêm <code>SUPABASE_URL</code> và <code>SUPABASE_SERVICE_ROLE_KEY</code> vào{' '}
              <code>.env.local</code> (và Vercel Environment Variables). Hệ thống sẽ tự động chuyển
              sang lưu trữ PostgreSQL đám mây.
            </p>
          </div>
        )}

        {/* 4 Real KPI Cards */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-5 rounded-2xl bg-neutral-900/70 border border-neutral-800 space-y-2">
            <div className="flex items-center justify-between text-xs text-neutral-400">
              <span>Tổng dự án video</span>
              <Film className="w-4 h-4 text-rose-400" />
            </div>
            <div className="text-3xl font-bold text-white">
              {snapshot?.summary.totalProjects ?? 0}
            </div>
            <p className="text-xs text-neutral-400">
              {snapshot?.summary.renderedProjects ?? 0} đã xuất MP4 •{' '}
              {snapshot?.summary.publishedProjects ?? 0} đã đăng TikTok
            </p>
          </div>

          <div className="p-5 rounded-2xl bg-neutral-900/70 border border-neutral-800 space-y-2">
            <div className="flex items-center justify-between text-xs text-neutral-400">
              <span>Tỉ lệ API thành công</span>
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
            </div>
            <div className="text-3xl font-bold text-white">
              {snapshot?.summary.successRatePercent ?? 100}%
            </div>
            <p className="text-xs text-neutral-400">
              Trên tổng {snapshot?.summary.totalApiCalls ?? 0} lượt gọi dịch vụ thật
            </p>
          </div>

          <div className="p-5 rounded-2xl bg-neutral-900/70 border border-neutral-800 space-y-2">
            <div className="flex items-center justify-between text-xs text-neutral-400">
              <span>Độ trễ trung bình / bước</span>
              <Clock className="w-4 h-4 text-amber-400" />
            </div>
            <div className="text-3xl font-bold text-white">
              {formatDuration(snapshot?.summary.avgPipelineMs ?? 0)}
            </div>
            <p className="text-xs text-neutral-400">
              Đo trực tiếp từ các phiên chạy thật
            </p>
          </div>

          <div className="p-5 rounded-2xl bg-neutral-900/70 border border-neutral-800 space-y-2">
            <div className="flex items-center justify-between text-xs text-neutral-400">
              <span>Chi phí vận hành</span>
              <Coins className="w-4 h-4 text-emerald-400" />
            </div>
            <div className="text-3xl font-bold text-white">
              {formatVnd(snapshot?.summary.totalEstimatedCostVnd ?? 0)}
            </div>
            <p className="text-xs text-neutral-400">
              Đang tối ưu 100% Free Tier (Gemini, Cloudflare, Vibi, Supabase)
            </p>
          </div>
        </section>

        {/* Project History Table */}
        <section className="rounded-2xl bg-neutral-900/70 border border-neutral-800 overflow-hidden">
          <div className="p-5 border-b border-neutral-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-white">Lịch sử dự án video</h2>
              <p className="text-xs text-neutral-400 mt-0.5">
                Tự động lưu mỗi khi phân tích sản phẩm, tạo giọng CapCut, tạo Video AI hoặc xuất MP4
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Tìm theo tên sản phẩm..."
                  className="bg-neutral-950 border border-neutral-800 rounded-xl pl-8 pr-3 py-1.5 text-xs text-white placeholder:text-neutral-500 focus:outline-none focus:border-rose-500 w-52"
                />
              </div>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'all' | ProjectStatus)}
                className="bg-neutral-950 border border-neutral-800 rounded-xl px-3 py-1.5 text-xs text-neutral-200 focus:outline-none"
              >
                <option value="all">Tất cả trạng thái</option>
                <option value="analyzed">Đã phân tích</option>
                <option value="voiced">Đã tạo giọng</option>
                <option value="ai_video_ready">Có Video AI</option>
                <option value="rendered">Đã xuất MP4</option>
                <option value="published">Đã đăng TikTok</option>
              </select>
              <button
                type="button"
                onClick={handleExportExcel}
                disabled={filteredProjects.length === 0}
                className="px-3 py-1.5 rounded-xl bg-neutral-950 border border-neutral-800 hover:border-neutral-700 hover:text-white text-neutral-300 text-xs font-medium flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                <Download className="w-3.5 h-3.5 text-emerald-400" />
                Xuất Excel
              </button>
            </div>
          </div>

          {filteredProjects.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <Film className="w-8 h-8 text-neutral-600 mx-auto" />
              <p className="text-sm font-medium text-neutral-300">
                Chưa có dự án nào được ghi nhận
              </p>
              <p className="text-xs text-neutral-500 max-w-md mx-auto">
                Hãy vào Studio tạo 1 video từ link TikTok Shop — hệ thống sẽ tự động lưu sản phẩm,
                kịch bản, độ trễ API và chi phí ước tính tại đây.
              </p>
              <Link
                href="/create"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-rose-600 hover:bg-rose-500 text-white transition"
              >
                <Plus className="w-3.5 h-3.5" />
                Mở Vipee Studio
              </Link>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-neutral-950/70 text-neutral-400 border-b border-neutral-800">
                  <tr>
                    <th className="py-3 px-4 font-medium">Sản phẩm</th>
                    <th className="py-3 px-4 font-medium">Trạng thái</th>
                    <th className="py-3 px-4 font-medium">Thời lượng</th>
                    <th className="py-3 px-4 font-medium">Chi phí ước tính</th>
                    <th className="py-3 px-4 font-medium">Cập nhật</th>
                    <th className="py-3 px-4 font-medium text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-800/70">
                  {filteredProjects.map((project) => {
                    const badge = STATUS_LABEL[project.status] || STATUS_LABEL.analyzed
                    return (
                      <tr
                        key={project.id}
                        className="hover:bg-neutral-800/30 transition cursor-pointer"
                        onClick={() => setSelectedProject(project)}
                      >
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-3 max-w-xs">
                            {project.thumbnailUrl ? (
                              /* eslint-disable-next-line @next/next/no-img-element */
                              <img
                                src={project.thumbnailUrl}
                                alt=""
                                className="w-10 h-10 rounded-lg object-cover border border-neutral-800 shrink-0 bg-neutral-950"
                              />
                            ) : (
                              <div className="w-10 h-10 rounded-lg bg-neutral-950 border border-neutral-800 flex items-center justify-center shrink-0">
                                <Film className="w-4 h-4 text-neutral-600" />
                              </div>
                            )}
                            <div className="min-w-0">
                              <p className="font-semibold text-white truncate">
                                {project.productName}
                              </p>
                              <p className="text-[11px] text-neutral-500">
                                {project.sceneCount} cảnh • {project.voiceProvider}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-medium border ${badge.tone}`}
                          >
                            {badge.text}
                          </span>
                        </td>
                        <td className="py-3 px-4 font-mono text-neutral-300">
                          {project.durationSec > 0 ? `${project.durationSec.toFixed(1)}s` : '—'}
                        </td>
                        <td className="py-3 px-4 font-mono text-emerald-300">
                          {formatVnd(project.estimatedCostVnd || 0)}
                        </td>
                        <td className="py-3 px-4 text-neutral-400">
                          {formatTime(project.updatedAt)}
                        </td>
                        <td
                          className="py-3 px-4 text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-1.5">
                            {project.videoUrl && (
                              <a
                                href={project.videoUrl}
                                download={`${project.productName.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40)}.mp4`}
                                target="_blank"
                                rel="noreferrer"
                                title="Tải video MP4 đã lưu trên Supabase Storage"
                                className="p-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30"
                              >
                                <Download className="w-3.5 h-3.5" />
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={() => setSelectedProject(project)}
                              className="px-2.5 py-1 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-[11px] cursor-pointer flex items-center gap-1"
                            >
                              {project.videoUrl && <Play className="w-3 h-3 text-rose-400" />}
                              Chi tiết
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDelete(project.id)}
                              title="Xóa dự án"
                              className="p-1.5 rounded-lg hover:bg-rose-950/50 text-neutral-500 hover:text-rose-400 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Bottom Grid: Service Cost Breakdown + Live API Logs */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Service Cost & Latency */}
          <div className="lg:col-span-6 rounded-2xl bg-neutral-900/70 border border-neutral-800 overflow-hidden">
            <div className="p-4 border-b border-neutral-800 flex items-center justify-between">
              <h2 className="text-sm font-bold text-white flex items-center gap-2">
                <Coins className="w-4 h-4 text-emerald-400" />
                Hiệu năng &amp; Chi phí theo dịch vụ
              </h2>
            </div>
            {!snapshot?.serviceBreakdown.length ? (
              <p className="p-6 text-xs text-neutral-500 text-center">
                Chưa có dữ liệu gọi API nào được ghi nhận.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-neutral-950/60 text-neutral-400 border-b border-neutral-800">
                    <tr>
                      <th className="py-2.5 px-4 font-medium">Dịch vụ</th>
                      <th className="py-2.5 px-3 font-medium text-right">Lượt</th>
                      <th className="py-2.5 px-3 font-medium text-right">TB</th>
                      <th className="py-2.5 px-4 font-medium text-right">Chi phí</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-800/60">
                    {snapshot.serviceBreakdown.map((row) => (
                      <tr key={row.service}>
                        <td className="py-2.5 px-4">
                          <div className="font-medium text-neutral-200">{row.label}</div>
                          {row.errorCalls > 0 && (
                            <div className="text-[11px] text-rose-400">
                              {row.errorCalls} lượt lỗi
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-neutral-300">
                          {row.totalCalls}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-neutral-400">
                          {formatDuration(row.avgDurationMs)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono text-emerald-300">
                          {formatVnd(row.totalCostVnd)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Recent API Telemetry Logs */}
          <div className="lg:col-span-6 rounded-2xl bg-neutral-900/70 border border-neutral-800 overflow-hidden">
            <div className="p-4 border-b border-neutral-800 flex items-center justify-between">
              <h2 className="text-sm font-bold text-white flex items-center gap-2">
                <Activity className="w-4 h-4 text-rose-400" />
                Nhật ký API gần nhất
              </h2>
              <span className="text-[11px] text-neutral-500 font-mono">
                {snapshot?.recentLogs.length ?? 0} bản ghi
              </span>
            </div>
            {!snapshot?.recentLogs.length ? (
              <p className="p-6 text-xs text-neutral-500 text-center">
                Các lượt gọi Import, Gemini, CapCut TTS, Video AI và Render sẽ hiện tại đây.
              </p>
            ) : (
              <div className="divide-y divide-neutral-800/60 max-h-80 overflow-y-auto">
                {snapshot.recentLogs.map((log) => (
                  <div
                    key={log.id}
                    className="px-4 py-2.5 flex items-start justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2">
                        {log.status === 'success' ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        ) : (
                          <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                        )}
                        <span className="font-medium text-neutral-200">{log.service}</span>
                        <span className="text-[11px] font-mono text-neutral-500">
                          {formatDuration(log.durationMs)}
                        </span>
                      </div>
                      {log.errorMessage && (
                        <p className="text-[11px] text-rose-300 truncate">{log.errorMessage}</p>
                      )}
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-[11px] text-neutral-500">
                        {formatTime(log.createdAt)}
                      </div>
                      {log.estimatedCostVnd > 0 && (
                        <div className="text-[11px] font-mono text-emerald-400">
                          {formatVnd(log.estimatedCostVnd)}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Project Detail Modal */}
      {selectedProject && (
        <div
          className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4"
          onClick={() => setSelectedProject(null)}
        >
          <div
            className="bg-neutral-900 border border-neutral-800 rounded-3xl max-w-2xl w-full max-h-[85vh] overflow-y-auto p-6 space-y-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-neutral-800 pb-4">
              <div className="space-y-1">
                <h3 className="text-base font-bold text-white">{selectedProject.productName}</h3>
                <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-400">
                  <span>{selectedProject.durationSec.toFixed(1)}s</span>
                  <span>•</span>
                  <span>{selectedProject.sceneCount} cảnh</span>
                  <span>•</span>
                  <span>Chi phí: {formatVnd(selectedProject.estimatedCostVnd || 0)}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedProject(null)}
                className="p-1.5 rounded-lg hover:bg-neutral-800 text-neutral-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {selectedProject.videoUrl && (
              <div className="rounded-2xl bg-neutral-950 border border-neutral-800 p-4 flex flex-col sm:flex-row items-center gap-4">
                <video
                  src={selectedProject.videoUrl}
                  controls
                  playsInline
                  preload="metadata"
                  className="w-40 aspect-[9/16] rounded-xl bg-black border border-neutral-800 object-cover shrink-0"
                />
                <div className="space-y-3 text-xs text-neutral-300 flex-1">
                  <div>
                    <p className="font-semibold text-white">Video MP4 đã lưu trên Cloud</p>
                    <p className="text-neutral-400 mt-0.5">
                      Lưu trữ trên Supabase Storage — bạn có thể xem lại hoặc tải về trên bất kỳ
                      thiết bị nào.
                    </p>
                  </div>
                  <a
                    href={selectedProject.videoUrl}
                    download={`${selectedProject.productName.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40)}.mp4`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs transition"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Tải video MP4 về máy
                  </a>
                </div>
              </div>
            )}

            {selectedProject.productUrl && (
              <a
                href={selectedProject.productUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-xs text-rose-400 hover:underline"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Mở link sản phẩm gốc
              </a>
            )}

            {selectedProject.caption && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-neutral-300">
                    Caption &amp; Hashtags TikTok
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopyCaption(selectedProject)}
                    className={`px-2.5 py-1 rounded-lg text-xs flex items-center gap-1 cursor-pointer transition ${
                      copiedProjectId === selectedProject.id
                        ? 'bg-emerald-600/20 text-emerald-300 border border-emerald-500/40'
                        : 'bg-neutral-800 hover:bg-neutral-700 text-neutral-200'
                    }`}
                  >
                    {copiedProjectId === selectedProject.id ? (
                      <>
                        <CheckCircle2 className="w-3 h-3" />
                        Đã sao chép
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        Sao chép
                      </>
                    )}
                  </button>
                </div>
                <div className="p-3 rounded-xl bg-neutral-950 border border-neutral-800 text-xs text-neutral-300 leading-relaxed space-y-2">
                  <p>{selectedProject.caption}</p>
                  {selectedProject.hashtags.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {selectedProject.hashtags.map((tag, i) => (
                        <span key={i} className="text-rose-400 font-mono">
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {selectedProject.storyboardScenes.length > 0 && (
              <div className="space-y-2">
                <span className="text-xs font-semibold text-neutral-300 block">
                  Kịch bản từng cảnh
                </span>
                <div className="space-y-2">
                  {selectedProject.storyboardScenes.map((scene, idx) => (
                    <div
                      key={scene.id || idx}
                      className="p-3 rounded-xl bg-neutral-950 border border-neutral-800 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-white">
                          Cảnh {idx + 1}: {scene.headline}
                        </span>
                        <span className="font-mono text-[11px] text-neutral-500">
                          {scene.duration.toFixed(1)}s
                        </span>
                      </div>
                      <p className="text-neutral-400 italic">&quot;{scene.voice}&quot;</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

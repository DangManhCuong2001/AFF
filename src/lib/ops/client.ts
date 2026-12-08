'use client'

import type {
  ApiUsageLogRecord,
  DashboardSnapshot,
  OpsServiceName,
  ProjectStatus,
  StoryboardSceneSummary,
  VideoProjectRecord,
} from './types'
import {SERVICE_META} from './types'

const PROJECTS_KEY = 'vipee_ops_projects_v1'
const LOGS_KEY = 'vipee_ops_logs_v1'

const STATUS_RANK: Record<ProjectStatus, number> = {
  failed: 0,
  analyzed: 1,
  voiced: 2,
  ai_video_ready: 3,
  rendered: 4,
  published: 5,
}

function readLocal<T>(key: string): T[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = localStorage.getItem(key)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function writeLocal<T>(key: string, value: T[]) {
  if (typeof window === 'undefined') return
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // ignore storage quota errors
  }
}

export interface SaveProjectPayload {
  id: string
  productId?: string | null
  productName: string
  category?: string
  priceVnd?: number | null
  productUrl?: string | null
  thumbnailUrl?: string | null
  status: ProjectStatus
  voiceProvider?: string
  visualMode?: string
  durationSec?: number
  sceneCount?: number
  caption?: string | null
  hashtags?: string[]
  storyboardScenes?: StoryboardSceneSummary[]
  tiktokPublishId?: string | null
  tiktokMode?: string | null
  videoUrl?: string | null
}

export function trackProjectMilestone(payload: SaveProjectPayload) {
  const now = new Date().toISOString()
  const list = readLocal<VideoProjectRecord>(PROJECTS_KEY)
  const idx = list.findIndex((p) => p.id === payload.id)
  const existing = idx >= 0 ? list[idx] : undefined
  const status =
    existing && payload.status !== 'failed' && STATUS_RANK[existing.status] > STATUS_RANK[payload.status]
      ? existing.status
      : payload.status

  const record: VideoProjectRecord = {
    id: payload.id,
    productId: payload.productId ?? existing?.productId ?? null,
    productName: payload.productName,
    category: payload.category || 'home',
    priceVnd: payload.priceVnd ?? existing?.priceVnd ?? null,
    productUrl: payload.productUrl ?? existing?.productUrl ?? null,
    thumbnailUrl: payload.thumbnailUrl ?? existing?.thumbnailUrl ?? null,
    status,
    voiceProvider: payload.voiceProvider || existing?.voiceProvider || 'vibi-capcut',
    visualMode: payload.visualMode || existing?.visualMode || 'vids-experiment',
    durationSec: payload.durationSec ?? existing?.durationSec ?? 0,
    sceneCount: payload.sceneCount ?? existing?.sceneCount ?? 0,
    caption: payload.caption ?? existing?.caption ?? null,
    hashtags: payload.hashtags ?? existing?.hashtags ?? [],
    storyboardScenes: payload.storyboardScenes ?? existing?.storyboardScenes ?? [],
    tiktokPublishId: payload.tiktokPublishId ?? existing?.tiktokPublishId ?? null,
    tiktokMode: payload.tiktokMode ?? existing?.tiktokMode ?? null,
    videoUrl: payload.videoUrl ?? existing?.videoUrl ?? null,
    estimatedCostVnd: existing?.estimatedCostVnd ?? 0,
    createdAt: existing?.createdAt || now,
    updatedAt: now,
  }

  if (idx >= 0) list[idx] = record
  else list.unshift(record)
  writeLocal(PROJECTS_KEY, list.slice(0, 100))

  return fetch('/api/ops/projects', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(record),
  }).catch(() => {
    // Non-blocking telemetry
  })
}

export function trackApiCall(input: {
  projectId?: string | null
  service: OpsServiceName
  status: 'success' | 'error'
  durationMs: number
  errorMessage?: string | null
  meta?: Record<string, unknown>
}) {
  const now = new Date().toISOString()
  const cost = input.status === 'success' ? (SERVICE_META[input.service]?.defaultCostVnd ?? 0) : 0
  const log: ApiUsageLogRecord = {
    id: typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}`,
    projectId: input.projectId ?? null,
    service: input.service,
    status: input.status,
    durationMs: Math.max(0, Math.round(input.durationMs)),
    estimatedCostVnd: cost,
    errorMessage: input.errorMessage ? input.errorMessage.slice(0, 300) : null,
    meta: input.meta,
    createdAt: now,
  }

  const logs = readLocal<ApiUsageLogRecord>(LOGS_KEY)
  logs.unshift(log)
  writeLocal(LOGS_KEY, logs.slice(0, 300))

  if (input.projectId && cost > 0) {
    const projects = readLocal<VideoProjectRecord>(PROJECTS_KEY)
    const proj = projects.find((p) => p.id === input.projectId)
    if (proj) {
      proj.estimatedCostVnd = (proj.estimatedCostVnd || 0) + cost
      proj.updatedAt = now
      writeLocal(PROJECTS_KEY, projects)
    }
  }

  void fetch('/api/ops/logs', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({...input, estimatedCostVnd: cost}),
  }).catch(() => {
    // Non-blocking telemetry
  })
}

const SUPABASE_MAX_VIDEO_BYTES = 50 * 1024 * 1024
const SERVER_PROXY_FALLBACK_MAX_BYTES = 4 * 1024 * 1024

function updateLocalProjectVideo(projectId: string, videoUrl: string) {
  const list = readLocal<VideoProjectRecord>(PROJECTS_KEY)
  const proj = list.find((p) => p.id === projectId)
  if (proj) {
    proj.videoUrl = videoUrl
    if (proj.status !== 'published') proj.status = 'rendered'
    proj.updatedAt = new Date().toISOString()
    writeLocal(PROJECTS_KEY, list)
  }
}

export async function uploadProjectVideoAsset(
  projectId: string,
  file: File,
): Promise<string | null> {
  if (!projectId || !file || file.size <= 0) return null
  if (file.size > SUPABASE_MAX_VIDEO_BYTES) {
    console.warn(
      `[ops/upload] File MP4 (${(file.size / (1024 * 1024)).toFixed(1)} MB) vượt giới hạn 50 MB của Supabase Storage.`,
    )
    return null
  }

  const contentType = file.type || 'video/mp4'
  let payload: ArrayBuffer
  try {
    payload = await file.arrayBuffer()
  } catch {
    return null
  }

  // 1. Direct upload via Supabase Signed Upload URL with up to 3 attempts
  // (recovers from transient HTTP/2 resets such as ERR_HTTP2_PROTOCOL_ERROR).
  const maxAttempts = 3
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const signed = await fetch('/api/ops/videos/sign', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({projectId}),
      })
      if (!signed.ok) {
        if (signed.status >= 400 && signed.status < 500) break
        throw new Error(`sign failed (${signed.status})`)
      }

      const upload = (await signed.json()) as {uploadUrl?: string; videoUrl?: string}
      if (!upload.uploadUrl || !upload.videoUrl) break

      const uploaded = await fetch(upload.uploadUrl, {
        method: 'PUT',
        headers: {'Content-Type': contentType, 'x-upsert': 'true'},
        body: new Blob([payload], {type: contentType}),
      })
      if (!uploaded.ok) {
        // 413 Payload Too Large or other permanent 4xx: don't retry
        if (uploaded.status === 413 || (uploaded.status >= 400 && uploaded.status < 500 && uploaded.status !== 408 && uploaded.status !== 429)) {
          console.warn(`[ops/upload] Supabase signed PUT rejected (${uploaded.status})`)
          break
        }
        throw new Error(`signed PUT failed (${uploaded.status})`)
      }

      const linked = await fetch('/api/ops/videos/complete', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({projectId, videoUrl: upload.videoUrl}),
      })
      if (!linked.ok) throw new Error(`complete failed (${linked.status})`)

      updateLocalProjectVideo(projectId, upload.videoUrl)
      return upload.videoUrl
    } catch (error) {
      console.warn(
        `[ops/upload] Signed upload attempt ${attempt}/${maxAttempts} failed:`,
        error instanceof Error ? error.message : error,
      )
      if (attempt < maxAttempts) {
        await new Promise((resolve) => setTimeout(resolve, 1000 * attempt))
      }
    }
  }

  // 2. Fallback to server proxy route for files <= 4 MB (under Vercel 4.5 MB limit)
  if (file.size <= SERVER_PROXY_FALLBACK_MAX_BYTES) {
    try {
      const form = new FormData()
      form.append('projectId', projectId)
      form.append('file', new Blob([payload], {type: contentType}), file.name || `${projectId}.mp4`)
      const res = await fetch('/api/ops/videos', {method: 'POST', body: form})
      if (res.ok) {
        const data = (await res.json()) as {videoUrl?: string | null}
        if (data.videoUrl) {
          updateLocalProjectVideo(projectId, data.videoUrl)
          return data.videoUrl
        }
      }
    } catch (fallbackErr) {
      console.warn('[ops/upload] Server fallback upload failed:', fallbackErr)
    }
  }

  return null
}

export function removeLocalProject(id: string) {
  writeLocal(
    PROJECTS_KEY,
    readLocal<VideoProjectRecord>(PROJECTS_KEY).filter((p) => p.id !== id),
  )
  writeLocal(
    LOGS_KEY,
    readLocal<ApiUsageLogRecord>(LOGS_KEY).filter((l) => l.projectId !== id),
  )
}

export function mergeWithLocalFallback(server: DashboardSnapshot): DashboardSnapshot {
  if (server.storageMode === 'supabase') return server

  const localProjects = readLocal<VideoProjectRecord>(PROJECTS_KEY)
  const localLogs = readLocal<ApiUsageLogRecord>(LOGS_KEY)

  const projectMap = new Map<string, VideoProjectRecord>()
  for (const p of localProjects) projectMap.set(p.id, p)
  for (const p of server.projects) {
    const existing = projectMap.get(p.id)
    if (!existing || new Date(p.updatedAt).getTime() >= new Date(existing.updatedAt).getTime()) {
      projectMap.set(p.id, p)
    }
  }

  const logMap = new Map<string, ApiUsageLogRecord>()
  for (const l of localLogs) logMap.set(`${l.service}-${l.createdAt.slice(0, 19)}`, l)
  for (const l of server.recentLogs) logMap.set(`${l.service}-${l.createdAt.slice(0, 19)}`, l)

  const projects = Array.from(projectMap.values()).sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
  )
  const logs = Array.from(logMap.values()).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  )

  const totalApiCalls = logs.length
  const successCalls = logs.filter((l) => l.status === 'success').length
  const successRatePercent = totalApiCalls > 0 ? Math.round((successCalls / totalApiCalls) * 100) : 100
  const byService = new Map<OpsServiceName, ApiUsageLogRecord[]>()
  for (const l of logs) {
    const list = byService.get(l.service) || []
    list.push(l)
    byService.set(l.service, list)
  }

  const serviceBreakdown = Array.from(byService.entries())
    .map(([service, entries]) => {
      const ok = entries.filter((e) => e.status === 'success').length
      return {
        service,
        label: SERVICE_META[service]?.label || service,
        totalCalls: entries.length,
        successCalls: ok,
        errorCalls: entries.length - ok,
        avgDurationMs: Math.round(entries.reduce((s, e) => s + e.durationMs, 0) / entries.length),
        totalCostVnd: entries.reduce((s, e) => s + (e.estimatedCostVnd || 0), 0),
      }
    })
    .sort((a, b) => b.totalCalls - a.totalCalls)

  return {
    storageMode: 'local',
    summary: {
      totalProjects: projects.length,
      renderedProjects: projects.filter((p) => p.status === 'rendered' || p.status === 'published').length,
      publishedProjects: projects.filter((p) => p.status === 'published').length,
      totalApiCalls,
      successRatePercent,
      avgPipelineMs:
        logs.length > 0 ? Math.round(logs.reduce((s, l) => s + l.durationMs, 0) / logs.length) : 0,
      totalEstimatedCostVnd: logs.reduce((s, l) => s + (l.estimatedCostVnd || 0), 0),
    },
    projects: projects.slice(0, 50),
    recentLogs: logs.slice(0, 40),
    serviceBreakdown,
  }
}

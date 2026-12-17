import fs from 'node:fs/promises'
import path from 'node:path'
import {
  SERVICE_META,
  estimateServiceCostVnd,
  type ApiUsageLogRecord,
  type DashboardSnapshot,
  type OpsServiceName,
  type ProjectStatus,
  type ServiceBreakdownRow,
  type StoryboardSceneSummary,
  type VideoProjectRecord,
} from './types'

export * from './types'

export interface CatalogProductRecord {
  id: string
  shopProductId: string | null
  productName: string
  category: string
  priceVnd: number | null
  productUrl: string | null
  thumbnailUrl: string | null
  createdAt: string
  updatedAt: string
}

interface LocalOpsFile {
  projects: VideoProjectRecord[]
  logs: ApiUsageLogRecord[]
}

const LOCAL_STORE_PATH = path.join(process.cwd(), '.data', 'vipee-ops.json')

let memoryFallback: LocalOpsFile = {projects: [], logs: []}

function getSupabaseConfig() {
  const rawUrl = process.env.SUPABASE_URL?.trim()
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  if (!rawUrl || !key) return null
  const url = rawUrl.replace(/\/rest\/v1\/?$/i, '').replace(/\/+$/, '')
  return {url, key}
}

async function supabaseFetch(endpoint: string, init: RequestInit = {}) {
  const cfg = getSupabaseConfig()
  if (!cfg) throw new Error('SUPABASE_NOT_CONFIGURED')
  const headers: Record<string, string> = {
    apikey: cfg.key,
    Authorization: `Bearer ${cfg.key}`,
    'Content-Type': 'application/json',
    ...(init.headers as Record<string, string> | undefined),
  }
  const res = await fetch(`${cfg.url}/rest/v1/${endpoint}`, {
    ...init,
    headers,
    cache: 'no-store',
  })
  if (!res.ok) {
    const body = await res.text().catch(() => '')
    throw new Error(`Supabase REST ${res.status}: ${body.slice(0, 200)}`)
  }
  const text = await res.text()
  return text ? JSON.parse(text) : null
}

async function readLocalStore(): Promise<LocalOpsFile> {
  try {
    const raw = await fs.readFile(LOCAL_STORE_PATH, 'utf8')
    const parsed = JSON.parse(raw) as Partial<LocalOpsFile>
    const data: LocalOpsFile = {
      projects: Array.isArray(parsed.projects) ? parsed.projects : [],
      logs: Array.isArray(parsed.logs) ? parsed.logs : [],
    }
    memoryFallback = data
    return data
  } catch {
    return memoryFallback
  }
}

async function writeLocalStore(data: LocalOpsFile): Promise<void> {
  memoryFallback = data
  try {
    await fs.mkdir(path.dirname(LOCAL_STORE_PATH), {recursive: true})
    await fs.writeFile(LOCAL_STORE_PATH, JSON.stringify(data, null, 2), 'utf8')
  } catch {
    // On read-only serverless filesystems without Supabase, keep in-memory fallback cleanly.
  }
}

const STATUS_RANK: Record<ProjectStatus, number> = {
  failed: 0,
  analyzed: 1,
  voiced: 2,
  ai_video_ready: 3,
  rendered: 4,
  published: 5,
}

function mergeStatus(prev: ProjectStatus | undefined, next: ProjectStatus): ProjectStatus {
  if (!prev) return next
  if (next === 'failed') return prev
  return STATUS_RANK[next] >= STATUS_RANK[prev] ? next : prev
}

function isMissingVideoUrlColumnError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error)
  return /video_url.*(column|schema cache)|Could not find the 'video_url' column/i.test(message)
}

export async function upsertVideoProject(
  input: Omit<VideoProjectRecord, 'createdAt' | 'updatedAt' | 'estimatedCostVnd'> & {
    estimatedCostVnd?: number
  },
): Promise<{storageMode: 'supabase' | 'local'; project: VideoProjectRecord}> {
  const now = new Date().toISOString()
  const cfg = getSupabaseConfig()

  if (cfg) {
    try {
      const existingRows = (await supabaseFetch(
        `video_projects?id=eq.${encodeURIComponent(input.id)}&select=*&limit=1`,
      )) as Array<Record<string, unknown>>
      const existing = existingRows?.[0]
      const catalog = await getCatalogProducts()
      let productId = input.productId && catalog.some((item) => item.id === input.productId)
        ? input.productId
        : existing?.product_id && catalog.some((item) => item.id === existing.product_id)
          ? String(existing.product_id)
          : null
      if (!productId) {
        const fromUrl = input.productUrl ? catalog.find((item) => item.productUrl === input.productUrl || (item.shopProductId && input.productUrl?.includes(item.shopProductId))) : null
        const match = fromUrl || catalog.find((item) => item.category === (input.category || 'home') && item.productName.trim().toLowerCase() === input.productName.trim().toLowerCase())
        productId = match?.id || (await upsertCatalogProduct({productName: input.productName, category: input.category, priceVnd: input.priceVnd, productUrl: input.productUrl, thumbnailUrl: input.thumbnailUrl})).id
      }
      const status = mergeStatus(existing?.status as ProjectStatus | undefined, input.status)
      const cost =
        typeof input.estimatedCostVnd === 'number'
          ? Math.max(Number(existing?.estimated_cost_vnd || 0), input.estimatedCostVnd)
          : Number(existing?.estimated_cost_vnd || 0)

      const row = {
        id: input.id,
        product_id: productId,
        product_name: input.productName,
        category: input.category || 'home',
        price_vnd: input.priceVnd ?? null,
        product_url: input.productUrl ?? null,
        thumbnail_url: input.thumbnailUrl ?? null,
        status,
        voice_provider: input.voiceProvider || 'vibi-capcut',
        visual_mode: input.visualMode || 'vids-experiment',
        duration_sec: input.durationSec || 0,
        scene_count: input.sceneCount || 0,
        caption: input.caption ?? null,
        hashtags: input.hashtags || [],
        storyboard_scenes: input.storyboardScenes || [],
        tiktok_publish_id: input.tiktokPublishId ?? existing?.tiktok_publish_id ?? null,
        tiktok_mode: input.tiktokMode ?? existing?.tiktok_mode ?? null,
        ...(input.videoUrl !== undefined || existing?.video_url
          ? {video_url: input.videoUrl ?? existing?.video_url ?? null}
          : {}),
        estimated_cost_vnd: cost,
        updated_at: now,
      }

      try {
        await supabaseFetch('video_projects', {
          method: 'POST',
          headers: {Prefer: 'resolution=merge-duplicates,return=minimal'},
          body: JSON.stringify(row),
        })
      } catch (error) {
        // Older production schemas may not have received the video_url migration yet.
        // Keep operational metadata in Supabase instead of silently switching stores.
        if (!isMissingVideoUrlColumnError(error)) throw error
        const legacyRow = Object.fromEntries(
          Object.entries(row).filter(([key]) => key !== 'video_url'),
        )
        await supabaseFetch('video_projects', {
          method: 'POST',
          headers: {Prefer: 'resolution=merge-duplicates,return=minimal'},
          body: JSON.stringify(legacyRow),
        })
      }

      return {
        storageMode: 'supabase',
        project: {
          ...input,
          productId,
          status,
          estimatedCostVnd: cost,
          createdAt: String(existing?.created_at || now),
          updatedAt: now,
        },
      }
    } catch (error) {
      console.warn('[ops/store] Supabase upsert failed, falling back to local:', error)
    }
  }

  const store = await readLocalStore()
  const idx = store.projects.findIndex((p) => p.id === input.id)
  const existing = idx >= 0 ? store.projects[idx] : undefined
  const status = mergeStatus(existing?.status, input.status)
  const estimatedCostVnd =
    typeof input.estimatedCostVnd === 'number'
      ? Math.max(existing?.estimatedCostVnd || 0, input.estimatedCostVnd)
      : existing?.estimatedCostVnd || 0

  const record: VideoProjectRecord = {
    ...input,
    productId: input.productId ?? existing?.productId ?? null,
    status,
    tiktokPublishId: input.tiktokPublishId ?? existing?.tiktokPublishId ?? null,
    tiktokMode: input.tiktokMode ?? existing?.tiktokMode ?? null,
    videoUrl: input.videoUrl ?? existing?.videoUrl ?? null,
    estimatedCostVnd,
    createdAt: existing?.createdAt || now,
    updatedAt: now,
  }

  if (idx >= 0) {
    store.projects[idx] = record
  } else {
    store.projects.unshift(record)
  }
  store.projects = store.projects.slice(0, 100)
  await writeLocalStore(store)
  return {storageMode: 'local', project: record}
}

export async function deleteVideoProject(id: string): Promise<{storageMode: 'supabase' | 'local'}> {
  const cfg = getSupabaseConfig()
  if (cfg) {
    try {
      await supabaseFetch(`video_projects?id=eq.${encodeURIComponent(id)}`, {
        method: 'DELETE',
      })
      return {storageMode: 'supabase'}
    } catch (error) {
      console.warn('[ops/store] Supabase delete failed, falling back to local:', error)
    }
  }

  const store = await readLocalStore()
  store.projects = store.projects.filter((p) => p.id !== id)
  store.logs = store.logs.filter((l) => l.projectId !== id)
  await writeLocalStore(store)
  return {storageMode: 'local'}
}

export async function recordApiUsageLog(input: {
  projectId?: string | null
  service: OpsServiceName
  status: 'success' | 'error'
  durationMs: number
  estimatedCostVnd?: number
  errorMessage?: string | null
  meta?: Record<string, unknown>
}): Promise<{storageMode: 'supabase' | 'local'; log: ApiUsageLogRecord}> {
  const now = new Date().toISOString()
  const cost =
    typeof input.estimatedCostVnd === 'number'
      ? input.estimatedCostVnd
      : estimateServiceCostVnd(input.service, input.status)
  const durationMs = Math.max(0, Math.round(input.durationMs || 0))
  const cfg = getSupabaseConfig()

  if (cfg) {
    try {
      const payload = {
        project_id: input.projectId || null,
        service: input.service,
        status: input.status,
        duration_ms: durationMs,
        estimated_cost_vnd: cost,
        error_message: input.errorMessage ? input.errorMessage.slice(0, 300) : null,
        meta: input.meta || {},
      }
      const inserted = (await supabaseFetch('api_usage_logs', {
        method: 'POST',
        headers: {Prefer: 'return=representation'},
        body: JSON.stringify(payload),
      })) as Array<Record<string, unknown>>

      if (input.projectId && cost > 0) {
        const existingRows = (await supabaseFetch(
          `video_projects?id=eq.${encodeURIComponent(input.projectId)}&select=estimated_cost_vnd&limit=1`,
        )) as Array<{estimated_cost_vnd?: number}>
        if (existingRows?.[0]) {
          const nextCost = Number(existingRows[0].estimated_cost_vnd || 0) + cost
          await supabaseFetch(`video_projects?id=eq.${encodeURIComponent(input.projectId)}`, {
            method: 'PATCH',
            body: JSON.stringify({estimated_cost_vnd: nextCost, updated_at: now}),
          })
        }
      }

      const row = inserted?.[0]
      return {
        storageMode: 'supabase',
        log: {
          id: String(row?.id || crypto.randomUUID()),
          projectId: input.projectId ?? null,
          service: input.service,
          status: input.status,
          durationMs,
          estimatedCostVnd: cost,
          errorMessage: input.errorMessage ?? null,
          meta: input.meta,
          createdAt: String(row?.created_at || now),
        },
      }
    } catch (error) {
      console.warn('[ops/store] Supabase log insert failed, falling back to local:', error)
    }
  }

  const store = await readLocalStore()
  const log: ApiUsageLogRecord = {
    id: crypto.randomUUID(),
    projectId: input.projectId ?? null,
    service: input.service,
    status: input.status,
    durationMs,
    estimatedCostVnd: cost,
    errorMessage: input.errorMessage ? input.errorMessage.slice(0, 300) : null,
    meta: input.meta,
    createdAt: now,
  }
  store.logs.unshift(log)
  store.logs = store.logs.slice(0, 300)

  if (input.projectId && cost > 0) {
    const proj = store.projects.find((p) => p.id === input.projectId)
    if (proj) {
      proj.estimatedCostVnd = (proj.estimatedCostVnd || 0) + cost
      proj.updatedAt = now
    }
  }

  await writeLocalStore(store)
  return {storageMode: 'local', log}
}

export function buildDashboardSnapshot(
  storageMode: 'supabase' | 'local',
  projects: VideoProjectRecord[],
  logs: ApiUsageLogRecord[],
): DashboardSnapshot {
  const sortedProjects = [...projects].sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
  )
  const sortedLogs = [...logs].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  )

  const totalApiCalls = sortedLogs.length
  const successCalls = sortedLogs.filter((l) => l.status === 'success').length
  const successRatePercent =
    totalApiCalls > 0 ? Math.round((successCalls / totalApiCalls) * 100) : 100

  const byService = new Map<OpsServiceName, ApiUsageLogRecord[]>()
  for (const log of sortedLogs) {
    const list = byService.get(log.service) || []
    list.push(log)
    byService.set(log.service, list)
  }

  const serviceBreakdown: ServiceBreakdownRow[] = Array.from(byService.entries())
    .map(([service, entries]) => {
      const ok = entries.filter((e) => e.status === 'success').length
      const err = entries.length - ok
      const avgDurationMs =
        entries.length > 0
          ? Math.round(entries.reduce((sum, e) => sum + e.durationMs, 0) / entries.length)
          : 0
      const totalCostVnd = entries.reduce((sum, e) => sum + (e.estimatedCostVnd || 0), 0)
      return {
        service,
        label: SERVICE_META[service]?.label || service,
        totalCalls: entries.length,
        successCalls: ok,
        errorCalls: err,
        avgDurationMs,
        totalCostVnd,
      }
    })
    .sort((a, b) => b.totalCalls - a.totalCalls)

  const avgPipelineMs =
    sortedLogs.length > 0
      ? Math.round(sortedLogs.reduce((sum, l) => sum + l.durationMs, 0) / sortedLogs.length)
      : 0

  const totalEstimatedCostVnd =
    sortedLogs.reduce((sum, l) => sum + (l.estimatedCostVnd || 0), 0) ||
    sortedProjects.reduce((sum, p) => sum + (p.estimatedCostVnd || 0), 0)

  return {
    storageMode,
    summary: {
      totalProjects: sortedProjects.length,
      renderedProjects: sortedProjects.filter(
        (p) => p.status === 'rendered' || p.status === 'published',
      ).length,
      publishedProjects: sortedProjects.filter((p) => p.status === 'published').length,
      totalApiCalls,
      successRatePercent,
      avgPipelineMs,
      totalEstimatedCostVnd,
    },
    projects: sortedProjects.slice(0, 50),
    recentLogs: sortedLogs.slice(0, 40),
    serviceBreakdown,
  }
}

export async function getDashboardSnapshot(): Promise<DashboardSnapshot> {
  const cfg = getSupabaseConfig()
  if (cfg) {
    try {
      const [rawProjects, rawLogs] = (await Promise.all([
        supabaseFetch('video_projects?select=*&order=updated_at.desc&limit=50'),
        supabaseFetch('api_usage_logs?select=*&order=created_at.desc&limit=200'),
      ])) as [Array<Record<string, unknown>>, Array<Record<string, unknown>>]

      const projects: VideoProjectRecord[] = (rawProjects || []).map((row) => ({
        id: String(row.id),
        productId: row.product_id ? String(row.product_id) : null,
        productName: String(row.product_name || ''),
        category: String(row.category || 'home'),
        priceVnd: row.price_vnd != null ? Number(row.price_vnd) : null,
        productUrl: row.product_url ? String(row.product_url) : null,
        thumbnailUrl: row.thumbnail_url ? String(row.thumbnail_url) : null,
        status: (row.status as ProjectStatus) || 'analyzed',
        voiceProvider: String(row.voice_provider || 'vibi-capcut'),
        visualMode: String(row.visual_mode || 'vids-experiment'),
        durationSec: Number(row.duration_sec || 0),
        sceneCount: Number(row.scene_count || 0),
        caption: row.caption ? String(row.caption) : null,
        hashtags: Array.isArray(row.hashtags) ? row.hashtags.map(String) : [],
        storyboardScenes: Array.isArray(row.storyboard_scenes)
          ? (row.storyboard_scenes as StoryboardSceneSummary[])
          : [],
        tiktokPublishId: row.tiktok_publish_id ? String(row.tiktok_publish_id) : null,
        tiktokMode: row.tiktok_mode ? String(row.tiktok_mode) : null,
        videoUrl: row.video_url ? String(row.video_url) : null,
        estimatedCostVnd: Number(row.estimated_cost_vnd || 0),
        createdAt: String(row.created_at || new Date().toISOString()),
        updatedAt: String(row.updated_at || new Date().toISOString()),
      }))

      const logs: ApiUsageLogRecord[] = (rawLogs || []).map((row) => ({
        id: String(row.id),
        projectId: row.project_id ? String(row.project_id) : null,
        service: (row.service as OpsServiceName) || 'gemini-analyze',
        status: row.status === 'error' ? 'error' : 'success',
        durationMs: Number(row.duration_ms || 0),
        estimatedCostVnd: Number(row.estimated_cost_vnd || 0),
        errorMessage: row.error_message ? String(row.error_message) : null,
        meta: (row.meta as Record<string, unknown>) || {},
        createdAt: String(row.created_at || new Date().toISOString()),
      }))

      return buildDashboardSnapshot('supabase', projects, logs)
    } catch (error) {
      console.warn('[ops/store] Supabase read failed, falling back to local:', error)
    }
  }

  const store = await readLocalStore()
  return buildDashboardSnapshot('local', store.projects, store.logs)
}

export async function getProjectsSnapshot(): Promise<{
  storageMode: 'supabase' | 'local'
  projects: VideoProjectRecord[]
}> {
  const cfg = getSupabaseConfig()
  if (cfg) {
    try {
      const rawProjects = (await supabaseFetch(
        'video_projects?select=*&order=updated_at.desc&limit=50',
      )) as Array<Record<string, unknown>>
      const projects: VideoProjectRecord[] = (rawProjects || []).map((row) => ({
        id: String(row.id),
        productId: row.product_id ? String(row.product_id) : null,
        productName: String(row.product_name || ''),
        category: String(row.category || 'home'),
        priceVnd: row.price_vnd != null ? Number(row.price_vnd) : null,
        productUrl: row.product_url ? String(row.product_url) : null,
        thumbnailUrl: row.thumbnail_url ? String(row.thumbnail_url) : null,
        status: (row.status as ProjectStatus) || 'analyzed',
        voiceProvider: String(row.voice_provider || 'vibi-capcut'),
        visualMode: String(row.visual_mode || 'vids-experiment'),
        durationSec: Number(row.duration_sec || 0),
        sceneCount: Number(row.scene_count || 0),
        caption: row.caption ? String(row.caption) : null,
        hashtags: Array.isArray(row.hashtags) ? row.hashtags.map(String) : [],
        storyboardScenes: Array.isArray(row.storyboard_scenes)
          ? (row.storyboard_scenes as StoryboardSceneSummary[])
          : [],
        tiktokPublishId: row.tiktok_publish_id ? String(row.tiktok_publish_id) : null,
        tiktokMode: row.tiktok_mode ? String(row.tiktok_mode) : null,
        videoUrl: row.video_url ? String(row.video_url) : null,
        estimatedCostVnd: Number(row.estimated_cost_vnd || 0),
        createdAt: String(row.created_at || new Date().toISOString()),
        updatedAt: String(row.updated_at || new Date().toISOString()),
      }))
      return {storageMode: 'supabase', projects}
    } catch (error) {
      console.warn('[ops/store] Supabase projects read failed, falling back to local:', error)
    }
  }
  const store = await readLocalStore()
  return {storageMode: 'local', projects: store.projects}
}

export async function getCatalogProductById(id: string): Promise<CatalogProductRecord | null> {
  const cfg = getSupabaseConfig()
  if (!cfg) return null
  const rows = (await supabaseFetch(
    `products?id=eq.${encodeURIComponent(id)}&select=id,shop_product_id,name,category,price_vnd,product_url,thumbnail_url,created_at,updated_at&limit=1`,
  )) as Array<Record<string, unknown>>
  const row = rows?.[0]
  if (!row) return null
  return {
    id: String(row.id),
    shopProductId: row.shop_product_id ? String(row.shop_product_id) : null,
    productName: String(row.name || ''),
    category: String(row.category || 'home'),
    priceVnd: row.price_vnd != null ? Number(row.price_vnd) : null,
    productUrl: row.product_url ? String(row.product_url) : null,
    thumbnailUrl: row.thumbnail_url ? String(row.thumbnail_url) : null,
    createdAt: String(row.created_at || new Date().toISOString()),
    updatedAt: String(row.updated_at || new Date().toISOString()),
  }
}

export async function deleteCatalogProduct(id: string): Promise<void> {
  const cfg = getSupabaseConfig()
  if (!cfg) throw new Error('SUPABASE_NOT_CONFIGURED')
  await supabaseFetch(`products?id=eq.${encodeURIComponent(id)}`, {
    method: 'DELETE',
  })
}

export async function getCatalogProducts(): Promise<CatalogProductRecord[]> {
  const cfg = getSupabaseConfig()
  if (!cfg) return []
  const rows = (await supabaseFetch(
    'products?select=id,shop_product_id,name,category,price_vnd,product_url,thumbnail_url,created_at,updated_at&order=updated_at.desc',
  )) as Array<Record<string, unknown>>
  return (rows || []).map((row) => ({
    id: String(row.id),
    shopProductId: row.shop_product_id ? String(row.shop_product_id) : null,
    productName: String(row.name || ''),
    category: String(row.category || 'home'),
    priceVnd: row.price_vnd != null ? Number(row.price_vnd) : null,
    productUrl: row.product_url ? String(row.product_url) : null,
    thumbnailUrl: row.thumbnail_url ? String(row.thumbnail_url) : null,
    createdAt: String(row.created_at || new Date().toISOString()),
    updatedAt: String(row.updated_at || new Date().toISOString()),
  }))
}

export async function upsertCatalogProduct(input: {
  productName: string
  category?: string
  priceVnd?: number | null
  productUrl?: string | null
  shopProductId?: string | null
  thumbnailUrl?: string | null
}): Promise<CatalogProductRecord> {
  const cfg = getSupabaseConfig()
  if (!cfg) throw new Error('SUPABASE_NOT_CONFIGURED')
  const now = new Date().toISOString()
  const shopProductId = input.shopProductId || input.productUrl || null
  const payload = {
    shop_product_id: shopProductId,
    name: input.productName,
    category: input.category || 'home',
    price_vnd: input.priceVnd ?? null,
    product_url: input.productUrl ?? null,
    thumbnail_url: input.thumbnailUrl ?? null,
    updated_at: now,
  }
  const rows = (await supabaseFetch(shopProductId ? 'products?on_conflict=shop_product_id' : 'products', {
    method: 'POST',
    headers: {Prefer: 'resolution=merge-duplicates,return=representation'},
    body: JSON.stringify(payload),
  })) as Array<Record<string, unknown>>
  const row = rows?.[0]
  return {
    id: String(row?.id || shopProductId || crypto.randomUUID()),
    shopProductId: row?.shop_product_id ? String(row.shop_product_id) : shopProductId,
    productName: String(row?.name || input.productName),
    category: String(row?.category || input.category || 'home'),
    priceVnd: row?.price_vnd != null ? Number(row.price_vnd) : input.priceVnd ?? null,
    productUrl: row?.product_url ? String(row.product_url) : input.productUrl ?? null,
    thumbnailUrl: row?.thumbnail_url ? String(row.thumbnail_url) : input.thumbnailUrl ?? null,
    createdAt: String(row?.created_at || now),
    updatedAt: String(row?.updated_at || now),
  }
}

export async function updateCatalogProduct(id: string, input: {
  productName: string
  category: string
  priceVnd: number | null
  productUrl: string | null
  thumbnailUrl: string | null
}): Promise<CatalogProductRecord> {
  const rows = (await supabaseFetch(`products?id=eq.${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: {Prefer: 'return=representation'},
    body: JSON.stringify({
      name: input.productName,
      category: input.category,
      price_vnd: input.priceVnd,
      product_url: input.productUrl,
      thumbnail_url: input.thumbnailUrl,
      updated_at: new Date().toISOString(),
    }),
  })) as Array<Record<string, unknown>>
  const row = rows?.[0]
  if (!row) throw new Error('Không tìm thấy sản phẩm để cập nhật.')
  return {
    id: String(row.id),
    shopProductId: row.shop_product_id ? String(row.shop_product_id) : null,
    productName: String(row.name),
    category: String(row.category || 'home'),
    priceVnd: row.price_vnd != null ? Number(row.price_vnd) : null,
    productUrl: row.product_url ? String(row.product_url) : null,
    thumbnailUrl: row.thumbnail_url ? String(row.thumbnail_url) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  }
}

const STORAGE_BUCKET = 'vipee-videos'
const STORAGE_REQUEST_TIMEOUT_MS = 45_000

async function fetchStorageWithTimeout(input: RequestInfo | URL, init: RequestInit): Promise<Response> {
  return fetch(input, {
    ...init,
    signal: AbortSignal.timeout(STORAGE_REQUEST_TIMEOUT_MS),
  })
}

export async function createProjectVideoUploadUrl(projectId: string): Promise<{
  uploadUrl: string
  videoUrl: string
}> {
  const cfg = getSupabaseConfig()
  if (!cfg) throw new Error('SUPABASE_NOT_CONFIGURED')
  const safeId = projectId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 100)
  const objectPath = `${safeId}.mp4`
  const response = await fetchStorageWithTimeout(
    `${cfg.url}/storage/v1/object/upload/sign/${STORAGE_BUCKET}/${objectPath}`,
    {
      method: 'POST',
      headers: {
        apikey: cfg.key,
        Authorization: `Bearer ${cfg.key}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({upsert: true}),
    },
  )
  if (!response.ok) {
    const error = await response.text().catch(() => '')
    throw new Error(`Supabase signed upload failed (${response.status}): ${error.slice(0, 200)}`)
  }
  const data = (await response.json()) as {token?: string}
  if (!data.token) throw new Error('Supabase không trả về upload token.')
  const uploadUrl = `${cfg.url}/storage/v1/object/upload/sign/${STORAGE_BUCKET}/${objectPath}?token=${encodeURIComponent(data.token)}`
  return {
    uploadUrl,
    videoUrl: `${cfg.url}/storage/v1/object/public/${STORAGE_BUCKET}/${objectPath}`,
  }
}

export async function linkProjectVideo(projectId: string, videoUrl: string): Promise<void> {
  const existingRows = (await supabaseFetch(
    `video_projects?id=eq.${encodeURIComponent(projectId)}&select=status&limit=1`,
  ).catch(() => [])) as Array<{status?: ProjectStatus}>
  const nextStatus = mergeStatus(existingRows?.[0]?.status, 'rendered')
  await supabaseFetch(`video_projects?id=eq.${encodeURIComponent(projectId)}`, {
    method: 'PATCH',
    body: JSON.stringify({video_url: videoUrl, status: nextStatus, updated_at: new Date().toISOString()}),
  })
}

export async function uploadProjectVideo(
  projectId: string,
  buffer: Buffer,
  contentType = 'video/mp4',
): Promise<{storageMode: 'supabase' | 'local'; videoUrl: string | null}> {
  const safeId = projectId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 100)
  const cfg = getSupabaseConfig()
  if (!cfg) {
    return {storageMode: 'local', videoUrl: null}
  }

  // Ensure public storage bucket exists (idempotent; ignore 409 already exists)
  await fetchStorageWithTimeout(`${cfg.url}/storage/v1/bucket`, {
    method: 'POST',
    headers: {
      apikey: cfg.key,
      Authorization: `Bearer ${cfg.key}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      id: STORAGE_BUCKET,
      name: STORAGE_BUCKET,
      public: true,
      file_size_limit: 52_428_800,
      allowed_mime_types: ['video/mp4'],
    }),
  }).catch(() => {})

  const objectPath = `${safeId}.mp4`
  const uploadRes = await fetchStorageWithTimeout(
    `${cfg.url}/storage/v1/object/${STORAGE_BUCKET}/${objectPath}`,
    {
      method: 'POST',
      headers: {
        apikey: cfg.key,
        Authorization: `Bearer ${cfg.key}`,
        'Content-Type': contentType,
        'x-upsert': 'true',
      },
      body: new Uint8Array(buffer),
    },
  )

  if (!uploadRes.ok) {
    const errText = await uploadRes.text().catch(() => '')
    throw new Error(`Supabase Storage upload failed (${uploadRes.status}): ${errText.slice(0, 200)}`)
  }

  const videoUrl = `${cfg.url}/storage/v1/object/public/${STORAGE_BUCKET}/${objectPath}`
  try {
    await supabaseFetch(`video_projects?id=eq.${encodeURIComponent(projectId)}`, {
      method: 'PATCH',
      body: JSON.stringify({
        video_url: videoUrl,
        status: 'rendered',
        updated_at: new Date().toISOString(),
      }),
    })
  } catch (error) {
    if (isMissingVideoUrlColumnError(error)) {
      // Preserve the rendered milestone on schemas awaiting the video_url migration.
      try {
        await supabaseFetch(`video_projects?id=eq.${encodeURIComponent(projectId)}`, {
          method: 'PATCH',
          body: JSON.stringify({status: 'rendered', updated_at: new Date().toISOString()}),
        })
      } catch (statusError) {
        console.warn('[ops/store] Failed to patch rendered status on video_projects:', statusError)
      }
    } else {
      console.warn('[ops/store] Failed to patch video_url on video_projects:', error)
    }
  }

  return {storageMode: 'supabase', videoUrl}
}

export async function pingSupabaseKeepalive(): Promise<{
  ok: boolean
  storageMode: 'supabase' | 'local'
  checkedAt: string
}> {
  const checkedAt = new Date().toISOString()
  const cfg = getSupabaseConfig()
  if (!cfg) {
    return {ok: true, storageMode: 'local', checkedAt}
  }
  await Promise.all([
    supabaseFetch('products?select=id&limit=1'),
    supabaseFetch('video_projects?select=id&limit=1'),
  ])
  return {ok: true, storageMode: 'supabase', checkedAt}
}

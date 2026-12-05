import type {ProjectStatus, VideoProjectRecord} from './types'

export interface ProductLibraryRecord {
  key: string
  catalogId?: string | null
  productName: string
  category: string
  priceVnd: number | null
  productUrl: string | null
  thumbnailUrl: string | null
  latestStatus: ProjectStatus
  projectCount: number
  renderedCount: number
  publishedCount: number
  latestProjectId: string
  latestProjectUpdatedAt: string
  latestVideoUrl: string | null
}

export function productKey(project: VideoProjectRecord): string {
  return productIdentity(project.productUrl, project.category, project.productName)
}

export function productIdentity(productUrl?: string | null, category?: string, productName?: string): string {
  const source = productUrl?.trim() || `${category || 'home'}:${productName || ''}`
  const productId = source.match(/(?:product|pdp)[^0-9]{0,3}(\d{10,})/i)?.[1]
  return productId ? `tiktok-product:${productId}` : source.toLowerCase()
}

/** Groups real production projects into a reusable product library view. */
export function buildProductLibrary(projects: VideoProjectRecord[]): ProductLibraryRecord[] {
  const groups = new Map<string, ProductLibraryRecord>()
  const sorted = [...projects].sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
  )

  for (const project of sorted) {
    const key = productKey(project)
    const current = groups.get(key)
    if (!current) {
      groups.set(key, {
        key,
        catalogId: project.productId ?? null,
        productName: project.productName,
        category: project.category,
        priceVnd: project.priceVnd ?? null,
        productUrl: project.productUrl ?? null,
        thumbnailUrl: project.thumbnailUrl ?? null,
        latestStatus: project.status,
        projectCount: 1,
        renderedCount: project.status === 'rendered' || project.status === 'published' ? 1 : 0,
        publishedCount: project.status === 'published' ? 1 : 0,
        latestProjectId: project.id,
        latestProjectUpdatedAt: project.updatedAt,
        latestVideoUrl: project.videoUrl ?? null,
      })
      continue
    }

    current.projectCount += 1
    if (!current.catalogId && project.productId) current.catalogId = project.productId
    if (project.status === 'rendered' || project.status === 'published') current.renderedCount += 1
    if (project.status === 'published') current.publishedCount += 1
    if (!current.thumbnailUrl && project.thumbnailUrl) current.thumbnailUrl = project.thumbnailUrl
    if (!current.productUrl && project.productUrl) current.productUrl = project.productUrl
    if (!current.latestVideoUrl && project.videoUrl) current.latestVideoUrl = project.videoUrl
  }

  return Array.from(groups.values())
}

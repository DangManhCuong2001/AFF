export type ProjectStatus =
  | 'analyzed'
  | 'voiced'
  | 'ai_video_ready'
  | 'rendered'
  | 'published'
  | 'failed'

export type OpsServiceName =
  | 'tiktok-import'
  | 'gemini-analyze'
  | 'cloudflare-context'
  | 'vibi-capcut'
  | 'vibi-elevenlabs'
  | 'elevenlabs'
  | 'google-tts'
  | 'google-vids'
  | 'remotion-render'
  | 'tiktok-publish'

export interface StoryboardSceneSummary {
  id: string
  headline: string
  voice: string
  duration: number
}

export interface VideoProjectRecord {
  id: string
  productId?: string | null
  productName: string
  category: string
  priceVnd?: number | null
  productUrl?: string | null
  thumbnailUrl?: string | null
  status: ProjectStatus
  voiceProvider: string
  visualMode: string
  durationSec: number
  sceneCount: number
  caption?: string | null
  hashtags: string[]
  storyboardScenes: StoryboardSceneSummary[]
  tiktokPublishId?: string | null
  tiktokMode?: string | null
  videoUrl?: string | null
  estimatedCostVnd: number
  createdAt: string
  updatedAt: string
}

export interface ApiUsageLogRecord {
  id: string
  projectId?: string | null
  service: OpsServiceName
  status: 'success' | 'error'
  durationMs: number
  estimatedCostVnd: number
  errorMessage?: string | null
  meta?: Record<string, unknown>
  createdAt: string
}

export interface ServiceBreakdownRow {
  service: OpsServiceName
  label: string
  totalCalls: number
  successCalls: number
  errorCalls: number
  avgDurationMs: number
  totalCostVnd: number
}

export interface DashboardSnapshot {
  storageMode: 'supabase' | 'local'
  summary: {
    totalProjects: number
    renderedProjects: number
    publishedProjects: number
    totalApiCalls: number
    successRatePercent: number
    avgPipelineMs: number
    totalEstimatedCostVnd: number
  }
  projects: VideoProjectRecord[]
  recentLogs: ApiUsageLogRecord[]
  serviceBreakdown: ServiceBreakdownRow[]
}

export const SERVICE_META: Record<
  OpsServiceName,
  {label: string; defaultCostVnd: number; tier: 'free' | 'paid'}
> = {
  'tiktok-import': {label: 'Quét link TikTok Shop', defaultCostVnd: 0, tier: 'free'},
  'gemini-analyze': {label: 'Gemini AI (Phân tích & Kịch bản)', defaultCostVnd: 0, tier: 'free'},
  'cloudflare-context': {label: 'Cloudflare Workers AI (Bối cảnh)', defaultCostVnd: 0, tier: 'free'},
  'vibi-capcut': {label: 'Vibi CapCut (Giọng đọc)', defaultCostVnd: 0, tier: 'free'},
  'vibi-elevenlabs': {label: 'Vibi ElevenLabs (Giọng đọc)', defaultCostVnd: 0, tier: 'free'},
  elevenlabs: {label: 'ElevenLabs (Giọng đọc)', defaultCostVnd: 0, tier: 'free'},
  'google-tts': {label: 'Google TTS (Thử nghiệm)', defaultCostVnd: 0, tier: 'free'},
  'google-vids': {label: 'Video AI 15s (Google Vids)', defaultCostVnd: 0, tier: 'free'},
  'remotion-render': {label: 'Remotion Render MP4', defaultCostVnd: 0, tier: 'free'},
  'tiktok-publish': {label: 'TikTok Posting API', defaultCostVnd: 0, tier: 'free'},
}

export function estimateServiceCostVnd(service: OpsServiceName, status: 'success' | 'error'): number {
  if (status === 'error') return 0
  return SERVICE_META[service]?.defaultCostVnd ?? 0
}


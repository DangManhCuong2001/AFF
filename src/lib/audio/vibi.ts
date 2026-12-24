const VIBI_API_BASE_URL = 'https://api.vibi.pro'
const DEFAULT_POLL_INTERVAL_MS = 800
const DEFAULT_TIMEOUT_MS = 45_000

export type VibiUpstreamProvider = 'elevenlabs' | 'minimax' | 'capcut'

interface VibiTTSOptions {
  pollIntervalMs?: number
  timeoutMs?: number
  upstreamProvider?: VibiUpstreamProvider
}

interface VibiTaskResponse {
  id?: string
  status?: 'pending' | 'processing' | 'completed' | 'failed'
  result?: {audio_url?: string}
  error?: unknown
}

function configuredUpstream(): VibiUpstreamProvider {
  const value = process.env.VIBI_UPSTREAM_PROVIDER?.trim().toLowerCase() || 'elevenlabs'
  if (value === 'elevenlabs' || value === 'minimax' || value === 'capcut') return value
  throw new Error('VIBI_UPSTREAM_PROVIDER chỉ nhận elevenlabs, minimax hoặc capcut')
}

async function jsonResponse(response: Response): Promise<VibiTaskResponse> {
  const text = await response.text()
  if (!text) return {}
  try { return JSON.parse(text) as VibiTaskResponse } catch { return {error: text.slice(0, 300)} }
}

function errorMessage(value: unknown): string {
  if (typeof value === 'string') return value.slice(0, 300)
  if (value && typeof value === 'object') {
    try { return JSON.stringify(value).slice(0, 300) } catch { return 'Lỗi không xác định' }
  }
  return 'Lỗi không xác định'
}

function requestBody(text: string, upstream: VibiUpstreamProvider) {
  if (upstream === 'capcut') {
    return {text, provider: 'capcut', model_id: 'capcut', language_code: 'vi', voice_settings: {speed: 1, pitch: 0}}
  }
  if (upstream === 'minimax') {
    return {text, provider: 'minimax', model_id: process.env.VIBI_MODEL_ID?.trim() || 'speech-2.8-turbo', language_code: 'Vietnamese', voice_settings: {speed: 1, pitch: 0, vol: 1}}
  }
  return {
    text,
    provider: 'elevenlabs',
    model_id: process.env.VIBI_MODEL_ID?.trim() || 'eleven_v4',
    language_code: 'vi',
    voice_settings: {stability: 0.44, similarity_boost: 0.8, speed: 1.1},
  }
}

function splitTextByLimit(text: string, maxChars: number): string[] {
  const cleaned = text.replace(/\s+/g, ' ').trim()
  if (cleaned.length <= maxChars) return [cleaned]
  const chunks: string[] = []
  let remaining = cleaned
  while (remaining.length > 0) {
    if (remaining.length <= maxChars) {
      chunks.push(remaining)
      break
    }
    const slice = remaining.slice(0, maxChars)
    let cut = Math.max(
      slice.lastIndexOf('.'),
      slice.lastIndexOf('!'),
      slice.lastIndexOf('?'),
      slice.lastIndexOf('…')
    )
    if (cut < Math.floor(maxChars * 0.45)) {
      cut = Math.max(slice.lastIndexOf(','), slice.lastIndexOf(';'))
    }
    if (cut < Math.floor(maxChars * 0.3)) {
      cut = slice.lastIndexOf(' ')
    }
    if (cut < 30) cut = maxChars
    chunks.push(remaining.slice(0, cut + 1).trim())
    remaining = remaining.slice(cut + 1).trim()
  }
  return chunks.filter(Boolean)
}

async function generateSingleVibiTTS(
  text: string,
  upstream: VibiUpstreamProvider,
  voiceId: string,
  apiKey: string,
  options?: VibiTTSOptions
): Promise<Buffer> {
  const endpoint = `${VIBI_API_BASE_URL}/v1/text-to-speech/${encodeURIComponent(voiceId)}`
  const createdResponse = await fetch(endpoint, {
    method: 'POST',
    headers: {'xi-api-key': apiKey, 'Content-Type': 'application/json'},
    body: JSON.stringify(requestBody(text, upstream)),
  })
  const created = await jsonResponse(createdResponse)
  if (!createdResponse.ok) throw new Error(`Vibi TTS HTTP ${createdResponse.status}: ${errorMessage(created.error)}`)
  if (!created.id) throw new Error('Vibi chưa trả mã tác vụ TTS')

  const timeoutMs = options?.timeoutMs ?? DEFAULT_TIMEOUT_MS
  const pollIntervalMs = options?.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS
  const deadline = Date.now() + timeoutMs
  let task = created
  while (task.status !== 'completed') {
    if (task.status === 'failed') throw new Error(`Vibi không tạo được giọng: ${errorMessage(task.error)}`)
    if (Date.now() >= deadline) throw new Error('Vibi tạo giọng quá thời gian chờ')
    if (task !== created || task.status === 'pending' || task.status === 'processing') {
      await new Promise(resolve => setTimeout(resolve, pollIntervalMs))
    }
    const statusResponse = await fetch(`${VIBI_API_BASE_URL}/v1/history/${encodeURIComponent(created.id)}`, {
      headers: {'xi-api-key': apiKey},
    })
    task = await jsonResponse(statusResponse)
    if (!statusResponse.ok) throw new Error(`Vibi status HTTP ${statusResponse.status}: ${errorMessage(task.error)}`)
  }

  const audioUrl = task.result?.audio_url
  if (!audioUrl) throw new Error('Vibi hoàn tất nhưng chưa trả đường dẫn audio')
  const resolvedAudioUrl = new URL(audioUrl, VIBI_API_BASE_URL).toString()
  const audioResponse = await fetch(resolvedAudioUrl, {headers: {'xi-api-key': apiKey}})
  if (!audioResponse.ok) throw new Error(`Không tải được audio Vibi: HTTP ${audioResponse.status}`)
  const audio = Buffer.from(await audioResponse.arrayBuffer())
  if (audio.length <= 500) throw new Error('Audio Vibi trả về không hợp lệ')
  return audio
}

/** Generate narration through Vibi, automatically chunking long CapCut scripts so TTS never truncates. */
export async function generateVibiTTS(text: string, options?: VibiTTSOptions): Promise<Buffer> {
  const apiKey = process.env.VIBI_API_KEY?.trim()
  const upstream = options?.upstreamProvider ?? configuredUpstream()
  const voiceId = upstream === 'capcut'
    ? process.env.VIBI_CAPCUT_VOICE_ID?.trim() || (configuredUpstream() === 'capcut' ? process.env.VIBI_DEFAULT_VOICE_ID?.trim() : '')
    : process.env.VIBI_DEFAULT_VOICE_ID?.trim()
  if (!apiKey) throw new Error('Chưa cấu hình VIBI_API_KEY')
  if (!voiceId) {
    throw new Error(upstream === 'capcut' ? 'Chưa cấu hình VIBI_CAPCUT_VOICE_ID' : 'Chưa cấu hình VIBI_DEFAULT_VOICE_ID')
  }

  const maxChunkChars = upstream === 'capcut' ? 420 : 1200
  const chunks = splitTextByLimit(text, maxChunkChars)
  if (chunks.length === 1) {
    return generateSingleVibiTTS(chunks[0], upstream, voiceId, apiKey, options)
  }

  // Generate chunks in parallel (typically 2-3 chunks for a 45-60s video) and concatenate cleanly
  const buffers = await Promise.all(
    chunks.map((chunk) => generateSingleVibiTTS(chunk, upstream, voiceId, apiKey, options))
  )
  return Buffer.concat(buffers)
}

/**
 * Fast, free Google Vietnamese TTS (~1.5s total) split into <= 180-char chunks in parallel.
 * Used both as an explicit fast option and as an automatic fallback when Vibi is overloaded.
 */
export async function generateGoogleVietnameseTTS(text: string): Promise<Buffer> {
  const cleaned = text.replace(/\s+/g, ' ').trim()
  if (!cleaned) throw new Error('Nội dung lời thoại trống')

  // Split into chunks <= 180 chars at sentence/comma/space boundaries
  const chunks: string[] = []
  let remaining = cleaned
  while (remaining.length > 0) {
    if (remaining.length <= 180) {
      chunks.push(remaining)
      break
    }
    const slice = remaining.slice(0, 180)
    let cut = Math.max(slice.lastIndexOf('.'), slice.lastIndexOf('!'), slice.lastIndexOf('?'), slice.lastIndexOf(','))
    if (cut < 60) cut = slice.lastIndexOf(' ')
    if (cut < 30) cut = 180
    chunks.push(remaining.slice(0, cut + 1).trim())
    remaining = remaining.slice(cut + 1).trim()
  }

  const buffers = await Promise.all(
    chunks.map(async (chunk) => {
      const url = `https://translate.google.com/translate_tts?ie=UTF-8&q=${encodeURIComponent(chunk)}&tl=vi&client=tw-ob`
      const res = await fetch(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        },
        signal: AbortSignal.timeout(15_000),
      })
      if (!res.ok) throw new Error(`Google TTS HTTP ${res.status}`)
      const buf = Buffer.from(await res.arrayBuffer())
      if (buf.length <= 100) throw new Error('Google TTS trả về audio rỗng')
      return buf
    })
  )

  return Buffer.concat(buffers)
}

export type MarketallVoiceProvider = 'capcut' | 'elevenlabs' | 'google'

/**
 * Smart Vietnamese TTS:
 * - "google": instant (~1.5s), never times out
 * - "capcut" / "elevenlabs": sends 1 single Vibi job (avoiding 6x queue congestion on api.vibi.pro),
 *   with automatic fallback to Google VN if Vibi times out so the video is NEVER silent.
 */
export async function generateSmartVietnameseVoice(
  fullText: string,
  options?: {
    provider?: MarketallVoiceProvider
    timeoutMs?: number
    fallbackGoogle?: boolean
  }
): Promise<{
  audio: Buffer
  providerUsed: string
  warning?: string
}> {
  const provider = options?.provider ?? 'capcut'
  const cleaned = fullText.replace(/\s+/g, ' ').trim()
  if (!cleaned) throw new Error('Nội dung lời thoại trống')

  if (provider === 'google') {
    const audio = await generateGoogleVietnameseTTS(cleaned)
    return { audio, providerUsed: 'google' }
  }

  try {
    const audio = await generateVibiTTS(cleaned, {
      upstreamProvider: provider,
      timeoutMs: options?.timeoutMs ?? 110_000,
      pollIntervalMs: 1_200,
    })
    return { audio, providerUsed: provider }
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Vibi lỗi'
    if (options?.fallbackGoogle !== false) {
      const fallbackAudio = await generateGoogleVietnameseTTS(cleaned)
      return {
        audio: fallbackAudio,
        providerUsed: 'google-fallback',
        warning: `Vibi (${provider}) quá chậm (${msg}) → đã tự chuyển sang giọng Google VN để video vẫn có thuyết minh.`,
      }
    }
    throw err
  }
}

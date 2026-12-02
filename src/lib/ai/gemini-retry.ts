const RETRYABLE_STATUSES = new Set([500, 503])
const DEFAULT_MODELS = ['gemini-flash-lite-latest', 'gemini-flash-lite-latest', 'gemini-flash-latest'] as const

export interface GeminiRetryOptions {
  apiKey: string
  body: string
  deadline?: number
  timeoutMs?: number
  models?: readonly string[]
  retryDelayMs?: number
}

export interface GeminiRetryResult {
  response: Response
  model: string
}

/**
 * Call Gemini generateContent with bounded retry + model fallback ONLY on
 * transient server overload (HTTP 500/503). Quota (429), auth (401/403), and
 * bad request (400) errors return immediately without spending extra calls.
 */
export async function fetchGeminiWithRetry(options: GeminiRetryOptions): Promise<GeminiRetryResult> {
  const models = options.models?.length ? options.models : DEFAULT_MODELS
  const timeoutMs = options.timeoutMs ?? 25_000
  const retryDelayMs = options.retryDelayMs ?? 700
  let lastResult: GeminiRetryResult | null = null

  for (let index = 0; index < models.length; index++) {
    const model = models[index]
    const remainingMs = options.deadline ? options.deadline - Date.now() : timeoutMs
    if (remainingMs <= 1000 && lastResult) return lastResult
    const perCallTimeout = Math.max(2000, Math.min(timeoutMs, remainingMs))

    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json', 'x-goog-api-key': options.apiKey.trim()},
      signal: AbortSignal.timeout(perCallTimeout),
      body: options.body,
    })

    lastResult = {response, model}
    if (response.ok || !RETRYABLE_STATUSES.has(response.status)) {
      return lastResult
    }

    if (index < models.length - 1) {
      const waitMs = Math.min(retryDelayMs, Math.max(0, (options.deadline ? options.deadline - Date.now() : timeoutMs) - 3000))
      if (waitMs > 0) {
        await new Promise(resolve => setTimeout(resolve, waitMs))
      }
    }
  }

  return lastResult!
}


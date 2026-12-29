import fs from 'node:fs/promises'
import path from 'node:path'
import { TikTokTokenData } from './types'

export interface TokenStore<T> {
  get(): Promise<T | null>
  set(data: T): Promise<void>
  clear(): Promise<void>
}

/**
 * File-based token storage for local / tmp persistence.
 */
export class FileTokenStore<T> implements TokenStore<T> {
  private filePath: string
  private memoryCache: T | null = null

  constructor(fileName: string) {
    const baseDir = process.env.VERCEL ? '/tmp' : path.join(process.cwd(), '.data')
    this.filePath = path.join(baseDir, fileName)
  }

  private async ensureDir() {
    const dir = path.dirname(this.filePath)
    try {
      await fs.mkdir(dir, { recursive: true })
    } catch {
      // ignore
    }
  }

  async get(): Promise<T | null> {
    try {
      const content = await fs.readFile(this.filePath, 'utf-8')
      const parsed = JSON.parse(content) as T
      this.memoryCache = parsed
      return parsed
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code
      if (code === 'ENOENT') {
        return this.memoryCache
      }
      return this.memoryCache
    }
  }

  async set(data: T): Promise<void> {
    this.memoryCache = data
    try {
      await this.ensureDir()
      await fs.writeFile(this.filePath, JSON.stringify(data, null, 2), 'utf-8')
    } catch (err) {
      console.warn('[TokenStore] Failed writing token to file, kept in memory cache:', err)
    }
  }

  async clear(): Promise<void> {
    this.memoryCache = null
    try {
      await fs.unlink(this.filePath)
    } catch {
      // ignore
    }
  }
}

const CLOUD_BUCKET = 'vipee-system'
const CLOUD_TOKEN_OBJECT = 'tiktok-token.json'

function getSupabaseCloudConfig(): { url: string; key: string } | null {
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '')
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim()
  if (!url || !key) return null
  return { url, key }
}

async function readCloudToken(): Promise<TikTokTokenData | null> {
  const cfg = getSupabaseCloudConfig()
  if (!cfg) return null
  try {
    const res = await fetch(`${cfg.url}/storage/v1/object/${CLOUD_BUCKET}/${CLOUD_TOKEN_OBJECT}`, {
      headers: { Authorization: `Bearer ${cfg.key}`, apikey: cfg.key },
      cache: 'no-store',
      signal: AbortSignal.timeout(8_000),
    })
    if (!res.ok) return null
    const parsed = (await res.json()) as TikTokTokenData
    return parsed?.accessToken ? parsed : null
  } catch {
    return null
  }
}

async function writeCloudToken(data: TikTokTokenData): Promise<void> {
  const cfg = getSupabaseCloudConfig()
  if (!cfg) return
  try {
    await fetch(`${cfg.url}/storage/v1/object/${CLOUD_BUCKET}/${CLOUD_TOKEN_OBJECT}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.key}`,
        apikey: cfg.key,
        'Content-Type': 'application/json',
        'x-upsert': 'true',
      },
      body: JSON.stringify(data),
      signal: AbortSignal.timeout(8_000),
    })
  } catch {
    // non-fatal
  }
}

async function clearCloudToken(): Promise<void> {
  const cfg = getSupabaseCloudConfig()
  if (!cfg) return
  try {
    await fetch(`${cfg.url}/storage/v1/object/${CLOUD_BUCKET}`, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${cfg.key}`,
        apikey: cfg.key,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ prefixes: [CLOUD_TOKEN_OBJECT] }),
      signal: AbortSignal.timeout(8_000),
    })
  } catch {
    // non-fatal
  }
}

/**
 * Hybrid token store for Serverless (Vercel), 24/7 Cloud Cron & local development.
 * Combines httpOnly session cookie, local file, and private Supabase Storage (`vipee-system/tiktok-token.json`)
 * so scheduled TikTok jobs keep working even when vipee.io.vn is closed and the Mac is off!
 */
export class HybridTokenStore implements TokenStore<TikTokTokenData> {
  private fileStore = new FileTokenStore<TikTokTokenData>('tiktok-token.json')

  async get(): Promise<TikTokTokenData | null> {
    // 1. Try reading from httpOnly request cookie
    try {
      const { cookies } = await import('next/headers')
      const cookieStore = await cookies()
      const raw = cookieStore.get('tiktok_token_session')?.value
      if (raw) {
        const decoded = Buffer.from(raw, 'base64').toString('utf-8')
        const parsed = JSON.parse(decoded) as TikTokTokenData
        if (parsed?.accessToken) {
          void this.fileStore.set(parsed)
          return parsed
        }
      }
    } catch {
      // Fallback if called outside Next.js request context
    }

    // 2. Fallback to file/memory storage
    const local = await this.fileStore.get()
    if (local?.accessToken) return local

    // 3. Fallback to private Supabase Storage (for Vercel cold starts & 24/7 GitHub Actions Cron!)
    const cloud = await readCloudToken()
    if (cloud?.accessToken) {
      void this.fileStore.set(cloud)
      return cloud
    }

    return null
  }

  async set(data: TikTokTokenData): Promise<void> {
    // Save to file & memory + private Supabase Storage in parallel
    await Promise.all([
      this.fileStore.set(data),
      writeCloudToken(data),
    ])

    // Save to httpOnly cookie if inside request context
    try {
      const { cookies } = await import('next/headers')
      const cookieStore = await cookies()
      const base64 = Buffer.from(JSON.stringify(data)).toString('base64')
      cookieStore.set('tiktok_token_session', base64, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/',
        maxAge: 30 * 24 * 3600, // 30 days
      })
    } catch {
      // Ignore if outside request context
    }
  }

  async clear(): Promise<void> {
    await Promise.all([
      this.fileStore.clear(),
      clearCloudToken(),
    ])

    try {
      const { cookies } = await import('next/headers')
      const cookieStore = await cookies()
      cookieStore.delete('tiktok_token_session')
    } catch {
      // Ignore
    }
  }
}

// Singleton instance for TikTok User Token Store
export const tikTokTokenStore = new HybridTokenStore()

import crypto from 'node:crypto'
import { TikTokTokenData, TikTokApiError } from './types'
import { oauthTokenResponseSchema } from './schemas'
import {
  getTikTokAccount,
  tikTokTokenStore,
  upsertTikTokAccount,
} from './token-store'

const TIKTOK_AUTH_BASE = 'https://www.tiktok.com/v2/auth/authorize/'
const TIKTOK_API_BASE = 'https://open.tiktokapis.com/v2'

export function getTikTokConfig() {
  const clientKey = process.env.TIKTOK_CLIENT_KEY?.trim() || ''
  const clientSecret = process.env.TIKTOK_CLIENT_SECRET?.trim() || ''
  let redirectUri = process.env.TIKTOK_REDIRECT_URI?.trim() || ''

  if (!redirectUri) {
    const appUrl =
      process.env.APP_URL?.trim() ||
      (process.env.VERCEL_PROJECT_PRODUCTION_URL
        ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
        : process.env.VERCEL_URL
        ? `https://${process.env.VERCEL_URL}`
        : 'https://vipee.io.vn')
    redirectUri = `${appUrl.replace(/\/$/, '')}/api/tiktok/callback`
  }

  return { clientKey, clientSecret, redirectUri }
}

export function generateOAuthState(): string {
  return crypto.randomBytes(24).toString('hex')
}

export function getAuthorizationUrl(state: string, customScope?: string): string {
  const { clientKey, redirectUri } = getTikTokConfig()

  if (!clientKey) {
    throw new Error(
      'TIKTOK_CLIENT_KEY is not defined in server environment variables.'
    )
  }
  if (!redirectUri) {
    throw new Error(
      'TIKTOK_REDIRECT_URI is not defined in server environment variables.'
    )
  }

  const scopes = customScope || ['user.info.basic', 'video.publish', 'video.upload'].join(',')

  const params = new URLSearchParams({
    client_key: clientKey,
    scope: scopes,
    response_type: 'code',
    redirect_uri: redirectUri,
    state,
  })

  return `${TIKTOK_AUTH_BASE}?${params.toString()}`
}

export async function fetchTikTokUserProfile(accessToken: string): Promise<{
  displayName?: string
  username?: string
  avatarUrl?: string
}> {
  // 1. Prefer Content Posting API creator_info/query (returns nickname, username & avatar using video.publish/upload scope!)
  try {
    const res = await fetch(
      `${TIKTOK_API_BASE}/post/publish/creator_info/query/`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json; charset=UTF-8',
        },
        body: '{}',
        signal: AbortSignal.timeout(10_000),
      },
    )
    if (res.ok) {
      const json = (await res.json()) as {
        data?: {
          creator_nickname?: string
          creator_username?: string
          creator_avatar_url?: string
        }
      }
      const d = json?.data
      if (d?.creator_nickname || d?.creator_username) {
        return {
          displayName: d.creator_nickname?.trim() || d.creator_username?.trim() || undefined,
          username: d.creator_username?.trim() || undefined,
          avatarUrl: d.creator_avatar_url?.trim() || undefined,
        }
      }
    }
  } catch {
    // fall through to user/info
  }

  // 2. Fallback: user/info with ONLY user.info.basic fields (omitting `username` which requires user.info.profile)
  try {
    const res = await fetch(
      `${TIKTOK_API_BASE}/user/info/?fields=open_id,avatar_url,display_name`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(10_000),
      },
    )
    if (!res.ok) return {}
    const json = (await res.json()) as {
      data?: { user?: { display_name?: string; avatar_url?: string } }
    }
    const user = json?.data?.user
    return {
      displayName: user?.display_name?.trim() || undefined,
      avatarUrl: user?.avatar_url?.trim() || undefined,
    }
  } catch {
    return {}
  }
}

export async function exchangeCodeForTokens(code: string): Promise<TikTokTokenData> {
  const { clientKey, clientSecret, redirectUri } = getTikTokConfig()

  if (!clientKey || !clientSecret || !redirectUri) {
    throw new TikTokApiError({
      code: 'CONFIG_MISSING',
      message: 'TikTok credentials (CLIENT_KEY, CLIENT_SECRET, REDIRECT_URI) are not configured in environment.',
      httpStatus: 500,
    })
  }

  const body = new URLSearchParams({
    client_key: clientKey,
    client_secret: clientSecret,
    code,
    grant_type: 'authorization_code',
    redirect_uri: redirectUri,
  })

  const res = await fetch(`${TIKTOK_API_BASE}/oauth/token/`, {
    method: 'POST',
    signal: AbortSignal.timeout(15_000),
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'Cache-Control': 'no-cache',
    },
    body: body.toString(),
  })

  const rawJson = await res.json().catch(() => ({}))

  if (!res.ok || rawJson.error) {
    const errorMsg = rawJson.error_description || rawJson.message || rawJson.error || 'Failed to exchange authorization code'
    throw new TikTokApiError({
      code: rawJson.error || 'OAUTH_EXCHANGE_FAILED',
      message: errorMsg,
      logId: rawJson.log_id,
      httpStatus: res.status,
    })
  }

  const parsed = oauthTokenResponseSchema.safeParse(rawJson)
  if (!parsed.success) {
    throw new TikTokApiError({
      code: 'INVALID_TOKEN_RESPONSE',
      message: `Invalid token payload received from TikTok: ${parsed.error.message}`,
      httpStatus: 502,
    })
  }

  const data = parsed.data
  const tokenData: TikTokTokenData = {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresAt: Date.now() + data.expires_in * 1000,
    refreshExpiresAt: data.refresh_expires_in ? Date.now() + data.refresh_expires_in * 1000 : undefined,
    openId: data.open_id,
    scope: data.scope,
    tokenType: data.token_type,
  }

  const profile = await fetchTikTokUserProfile(tokenData.accessToken)
  await Promise.all([
    tikTokTokenStore.set(tokenData),
    upsertTikTokAccount({ ...tokenData, ...profile }),
  ])
  return tokenData
}

export async function refreshAccessToken(currentRefreshToken: string): Promise<TikTokTokenData> {
  const { clientKey, clientSecret } = getTikTokConfig()

  if (!clientKey || !clientSecret) {
    throw new TikTokApiError({
      code: 'CONFIG_MISSING',
      message: 'TikTok credentials are missing for refreshing token.',
      httpStatus: 500,
    })
  }

  const body = new URLSearchParams({
    client_key: clientKey,
    client_secret: clientSecret,
    grant_type: 'refresh_token',
    refresh_token: currentRefreshToken,
  })

  const res = await fetch(`${TIKTOK_API_BASE}/oauth/token/`, {
    method: 'POST',
    signal: AbortSignal.timeout(15_000),
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'Cache-Control': 'no-cache',
    },
    body: body.toString(),
  })

  const rawJson = await res.json().catch(() => ({}))

  if (!res.ok || rawJson.error) {
    const errorMsg = rawJson.error_description || rawJson.message || rawJson.error || 'Failed to refresh token'
    throw new TikTokApiError({
      code: rawJson.error || 'TOKEN_REFRESH_FAILED',
      message: errorMsg,
      logId: rawJson.log_id,
      httpStatus: res.status,
    })
  }

  const parsed = oauthTokenResponseSchema.safeParse(rawJson)
  if (!parsed.success) {
    throw new TikTokApiError({
      code: 'INVALID_TOKEN_RESPONSE',
      message: `Invalid refresh token response: ${parsed.error.message}`,
      httpStatus: 502,
    })
  }

  const data = parsed.data
  const tokenData: TikTokTokenData = {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresAt: Date.now() + data.expires_in * 1000,
    refreshExpiresAt: data.refresh_expires_in ? Date.now() + data.refresh_expires_in * 1000 : undefined,
    openId: data.open_id,
    scope: data.scope,
    tokenType: data.token_type,
  }

  await Promise.all([
    tikTokTokenStore.set(tokenData),
    upsertTikTokAccount(tokenData),
  ])
  return tokenData
}

export async function getValidAccessToken(openId?: string): Promise<string> {
  const tokenData = openId
    ? await getTikTokAccount(openId)
    : (await tikTokTokenStore.get()) || (await getTikTokAccount())
  if (!tokenData || !tokenData.accessToken) {
    throw new TikTokApiError({
      code: 'NOT_CONNECTED',
      message: openId
        ? `Kênh TikTok (${openId.slice(0, 8)}) chưa được kết nối. Hãy kết nối lại trong mục Kết nối.`
        : 'TikTok is not connected. Please connect your TikTok account first.',
      httpStatus: 401,
    })
  }

  // Check if expired or about to expire in the next 60 seconds
  const now = Date.now()
  if (now >= tokenData.expiresAt - 60000) {
    if (!tokenData.refreshToken) {
      throw new TikTokApiError({
        code: 'TOKEN_EXPIRED_NO_REFRESH',
        message: 'TikTok access token has expired and no refresh token is available. Please reconnect.',
        httpStatus: 401,
      })
    }
    const refreshed = await refreshAccessToken(tokenData.refreshToken)
    return refreshed.accessToken
  }

  return tokenData.accessToken
}

export async function disconnectTikTok(): Promise<void> {
  const tokenData = await tikTokTokenStore.get()
  if (tokenData?.accessToken) {
    const { clientKey, clientSecret } = getTikTokConfig()
    try {
      const body = new URLSearchParams({
        client_key: clientKey,
        client_secret: clientSecret,
        token: tokenData.accessToken,
      })
      await fetch(`${TIKTOK_API_BASE}/oauth/revoke/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
      })
    } catch {
      // Best effort revoke
    }
  }
  await tikTokTokenStore.clear()
}

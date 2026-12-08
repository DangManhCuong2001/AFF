---
description: Mandatory architecture, security, and stability boundaries for Vipee Studio.
---

# Architecture & Safety Rules — Vipee Studio

1. **Strict Client vs. Server Separation**:
   - Never import `src/lib/ops/store.ts` (uses `node:fs/promises` and `SUPABASE_SERVICE_ROLE_KEY`) into any `'use client'` file.
   - Client components must only import types from `src/lib/ops/types.ts` and browser helpers from `src/lib/ops/client.ts`.
2. **Secret & Credential Protection**:
   - Never expose `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `CLOUDFLARE_API_TOKEN`, `VIBI_API_KEY`, or `TIKTOK_CLIENT_SECRET` to the client bundle (no `NEXT_PUBLIC_` prefix).
   - Never commit `.env.local` or paste real secrets into code, logs, or docs.
3. **Preserve AI Motion Prompt Moderation Boundary**:
   - Keep `motion.prompt` unmodified when sending to server validation (`POST /api/experiments/vids`).
   - Only expand to the 15-second 4-beat sequence via `expandPromptForLongDuration` at the point of dispatch to the local Google Vids Bridge.
4. **Prevent React Render Loops**:
   - Always pass stable state setters (`setVidsClips`) or `useCallback`-memoized handlers into `VidsExperimentPanel` (never inline arrow functions).
5. **Keep TikTok App Review Pages Stable**:
   - Do not modify the English landing page (`/`) or legal pages (`/privacy`, `/terms`, `/data-deletion`) unless explicitly requested.
6. **Mandatory Pre-Push Verification**:
   - Always run `pnpm typecheck`, `pnpm test:demo`, `pnpm test:planning`, and `pnpm build` before committing or pushing changes.

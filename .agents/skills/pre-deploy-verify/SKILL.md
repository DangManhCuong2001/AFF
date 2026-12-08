---
name: pre-deploy-verify
description: >-
  Run the full Vipee Studio pre-deployment verification pipeline (TypeScript check,
  unit/integration tests, production build, and optional live production smoke test).
  Use before pushing to main or preparing for a demo.
---

# Pre-Deploy Verification Skill

Execute this verification checklist before pushing changes to `main` or running a live demo.

## Steps

1. **TypeScript & Core Unit Suites**:
   ```bash
   pnpm typecheck
   pnpm test:demo
   pnpm test:planning
   pnpm test:tiktok
   pnpm test:vids-bridge
   ```
   - All suites must exit with code `0`.

2. **Production Build Check**:
   ```bash
   pnpm build
   ```
   - Confirm Turbopack compilation succeeds and all static/dynamic routes build without TypeScript or bundler errors.

3. **Check Working Tree Hygiene**:
   ```bash
   git status -s
   ```
   - Ensure `.env.local`, temporary scratch files, or untracked media artifacts are never staged.

4. **Live Production Smoke Test** (after Vercel deploy completes):
   ```bash
   pnpm test:smoke-prod
   ```
   - Confirm all 11 checks against `https://www.vipee.io.vn` pass (core pages HTTP 200, Supabase PostgreSQL connectivity, Product CRUD round-trip with cleanup, TikTok status, and Fujihome URL import without bogus `7000` price).

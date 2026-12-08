---
name: e2e-demo-check
description: >-
  Execute an end-to-end browser QA check of all Vipee Studio core flows (Landing,
  Product Catalog CRUD, 3-step Video Creation with Gemini + CapCut TTS + Remotion MP4,
  Google Vids Bridge, and Operations Dashboard) before a live demo.
---

# E2E Demo Check Skill

Use this runbook to verify every user-facing flow in a real Chrome browser before a demo.

## Prerequisites
- Target either `http://localhost:3000` (start `pnpm dev`) or production `https://www.vipee.io.vn`.
- If testing 15s AI video clips, also start `pnpm vids:bridge` (`http://127.0.0.1:4317`) and connect the Google Vids Chrome Extension on an open Google Vids document.

## Browser Verification Flow

1. **Landing, Legal & Navigation**:
   - Check `/`, `/privacy`, `/terms`, `/data-deletion`, `/integrations` render cleanly with zero console or 4xx/5xx errors.
   - Verify `StudioHeader` tabs switch cleanly between `/create`, `/products`, and `/dashboard`.

2. **Product Catalog CRUD (`/products` & `/products/detail`)**:
   - Verify 3 KPI cards, Supabase storage indicator, search filter, and product thumbnails.
   - Create a manual test product → open `/products/detail?id=...` → edit name/price (`PATCH`) → click **Tạo video mới** → delete the test product (`DELETE`) so no test junk remains.

3. **3-Step Video Creation (`/create`)**:
   - **Step 1**: Import a TikTok Shop URL (e.g. Fujihome A10DG) → verify real name, valid price (not `7000`), and HD images.
   - **Step 2**: Run Gemini Vision + Cloudflare Context analysis → verify 4–6 scenes & 3 Hooks → switch Hook, edit Scene 1 dialogue, confirm `vibi-capcut` TTS regenerates cleanly.
   - **Step 3**: Verify 9:16 preview & BGM toggle → (optional) generate 15s AI clip via Bridge → click **Xuất Video MP4** and verify WebCodecs export + Supabase Storage upload.

4. **Operations Dashboard (`/dashboard`)**:
   - Verify 4 KPIs (0đ Free Tier), status filter, search, detail modal (Cloud MP4 playback + script + Copy Caption button), API logs, and **Xuất Excel (`.xls`)**.
   - Clean up temporary test records unless the user explicitly asks to keep them.

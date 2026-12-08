---
description: Data integrity, anti-hallucination AI copy guardrails, and operational state rules.
---

# Data Integrity & AI Grounding Rules

1. **Grounded Commerce Copy (Anti-Hallucination)**:
   - Every product claim, number, measurement unit, and material in generated scripts must be traceable to `ProductFact` (`evidenceIds`) extracted from user input or Gemini Vision observations of real product photos.
   - Never relax `validateCommerceCopy` in `src/lib/ai/validate-commerce-copy.ts` (keep unit checks, negation preservation, and forbidden TikTok policy/fake-discount filters intact).
2. **Price Parsing Safety**:
   - Always strip URLs before running Vietnamese price regexes in `src/lib/tiktok-shop/import.ts` so query tokens (e.g., `_d=df0gal7kgiclc9`) are never misparsed as bogus prices (like `7000đ`).
3. **Monotonic Project Status & Upload Resilience**:
   - Never downgrade a `published` project status back to `rendered` when linking a Cloud MP4 URL (`mergeStatus` in `src/lib/ops/store.ts` and `updateLocalProjectVideo` in `src/lib/ops/client.ts`).
   - Direct Supabase Storage uploads (`uploadProjectVideoAsset`) must keep retry logic and respect the 50 MB Free Tier cap.
4. **Honest Free-Tier Cost Accounting**:
   - Keep `defaultCostVnd: 0` in `SERVICE_META` for services currently operating on Free Tier; never hardcode synthetic cost estimates.
5. **Database Schema Consistency**:
   - Keep `products.shop_product_id` unique for idempotent upserts and `video_projects.product_id` with `ON DELETE SET NULL` so deleting a catalog product never destroys video history.

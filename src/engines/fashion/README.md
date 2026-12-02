# Fashion Video Engine

## Overview

Engine dedicated to Apparel, Footwear, and Fashion Accessories for TikTok.

## Core Selling Mechanism

- **TRY-ON & FIT SHOWCASE**: Highlights fabric texture, drape, silhouette, sizing, and styling inspiration (OOTD).

## Planned Formats

- `styling-haul`: Multiple mix-and-match outfit combinations.
- `try-on-review`: Real fit test with motion walk and 360 spin.
- `fabric-detail`: Macro showcase of stitching, material elasticity, and breathability.
- `before-after-fit`: Unflattering loose outfit vs tailored styled look.

## Status

- The Lina v2.1 reference selector, evidence gate and prompt builders are implemented in `lina-v2.ts`.
- `FashionImageProvider.ts` defines the isolated provider contract. `POST /api/fashion/outfit` uses Cloudflare FLUX.2 Klein 4B with seller, angle-matched identity and pose references, and rejects `ready: false` plans before any provider call.
- Outfit generation currently uses a neutral studio background generated in the same image. It does not consume the Home context-image endpoint or require a separate background upload.
- `POST /api/fashion/outfit/review` performs an isolated visual quality review of identity, product fidelity, anatomy/contact and requested view. Only a `pass` report can continue to video planning; uncertainty is held for review instead of being auto-approved.
- `lina-v2-video.ts` builds a 16-second Fashion plan from two approved outfit stills: one full-body hero clip and one detail clip, each eight seconds.
- Every Fashion clip carries exactly three Vids ingredients:
  - `Ingredient image 0` is the approved outfit composition and exact first-frame primary visual source.
  - `Ingredient image 1` only verifies garment/product fidelity.
  - `Ingredient image 2` only verifies Lina face identity for the requested angle.
- Veo Fashion Motion Prompt Standard (enforced across all fashion categories):
  - 6 production sections: `REFERENCE CONTINUITY`, `CAMERA / FRAMING`, `PRIMARY ACTION`, `PRODUCT FOCUS`, `PAYOFF / END STATE`, `NEGATIVE CONSTRAINTS`.
  - No contradictory "sole visual source of truth" wording.
  - Natural motion replacing rigid steps: subtle weight shift + one small relaxed forward step + slight torso turn.
  - Garment fidelity strictly higher priority than dramatic motion.
  - Full-body framing preserved by default (outfit showcase, no forced artificial close-up unless source is a dedicated detail image).
  - Camera static or near-static with no cuts and no zoom.
- Google Vids bridge engine `fashion-ingredients` is separate from the existing Home `create-ui` engine. Home keeps its one-image contract and Fashion jobs require the extension capability introduced in version 0.4.0.
- The Fashion UI (`src/components/fashion/FashionStudio.tsx`), Server Review Attestation (`fashion-attestation.ts`), and Video Plan API (`POST /api/fashion/video/plan`) are implemented. Video generation requires server-signed attestations for both Hero and Detail outfits before Bridge jobs can be created.
- When the engine is implemented, register it via `engineRegistry.register(new FashionEngine())`.

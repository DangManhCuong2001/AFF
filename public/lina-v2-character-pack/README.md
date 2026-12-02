# Lina v2 Character Pack

Production-candidate reference pack for Vipee Fashion. The machine-readable source of truth is `character-spec.json`; the runtime contract is `src/engines/fashion/lina-v2.ts`.

## Version and status

- Character ID: `lina_v2`
- Pack version: `2.1.0`
- Status: production candidate; generated outputs still require the quality gate in `prompts/05-quality-gate.txt`

## Source-of-truth order

1. Seller images define the product and the product angles that may be shown.
2. `face-front-neutral.jpg` and `face-3q.jpg` define Lina's identity.
3. Body anchors define pose, framing and approximate proportions only.
4. `hand-natural.jpg` defines local hand geometry only; it is not an identity anchor.

When the references conflict, do not blend them. Reject the generation or choose a simpler supported shot.

## Actual inventory

| File | Role | Resolution | Supported use |
| --- | --- | --- | --- |
| `face-front-neutral.jpg` | identity | 1024×1536 | front face and half-body |
| `face-3q.jpg` | identity | 1024×1536 | left three-quarter face |
| `face-profile.jpg` | identity support | 1024×1536 | left profile only |
| `body-front.jpg` | pose | 1080×1920 | full-body front |
| `body-3q-left.jpg` | pose | 1080×1920 | full-body left three-quarter |
| `body-side-left.jpg` | pose | 1080×1920 | full-body left profile |
| `body-back.jpg` | pose | 1080×1920 | rear view with face hidden |
| `hand-natural.jpg` | geometry | 1024×1536 | back-of-hand detail only |

Right-side, right-three-quarter, ear, neck/chest, wrist, palm, grip and seated anchors are not present. Do not claim or synthesize those views from this pack without a separately reviewed reference.

## Seller-evidence rule

- Front seller image → front output only.
- Three-quarter seller image → matching three-quarter output.
- Side seller image → matching side output.
- Back seller image → back output.
- Detail image → matching product detail only.
- Shoes require evidence that the purchased item is a pair before showing two shoes.

A front image does not authorize a side/back turn. A photo containing accessories does not prove those accessories are included.

## Prompt composition

The files in `prompts/` are complete policy documents. Production code should use the typed planner in `src/engines/fashion/lina-v2.ts`, which embeds the applicable identity, evidence and product-kind rules in one prompt. Do not send a model instructions such as “apply the other prompt” unless that other prompt is actually included in the same request.

## Character Bible

`character-bible.png` is a legacy concept sheet. It includes filenames that are not shipped in this pack and must not be used as the inventory or runtime contract. See `character-bible.md` for the corrected inventory.

## Asset notes

The anchor files were generated independently and normalized without cropping or geometric distortion. Because independently generated views may drift, identity references take priority over faces visible inside pose references. Use the smallest angle-matched reference set and run the quality gate on every result.

# Lina v2.1 — Corrected Character Bible

This document supersedes the inventory and package tree printed inside `character-bible.png`.

## Canonical identity

- `anchors/face-front-neutral.jpg`
- `anchors/face-3q.jpg`

`face-profile.jpg` supports the left profile but does not override the two canonical identity images. Body images are pose references. The hand image is a local geometry reference.

## Supported views

| Output view | Identity reference | Pose reference | Required seller view |
| --- | --- | --- | --- |
| Full body front | `face-front-neutral.jpg` | `body-front.jpg` | front |
| Full body 3/4 left | `face-3q.jpg` | `body-3q-left.jpg` | three-quarter |
| Left side | `face-profile.jpg` | `body-side-left.jpg` | side |
| Back | none; face must remain hidden | `body-back.jpg` | back |
| Half body front | `face-front-neutral.jpg` | `body-front.jpg` | front |
| Face detail | `face-front-neutral.jpg` | none | matching product detail |
| Hand detail | none | `hand-natural.jpg` | matching product detail |

## Unsupported views

Right profile, right three-quarter, palm, wrist close-up, ear close-up, neck/chest close-up, seated pose and grip poses are not shipped. Add and review a real anchor before enabling one of these views.

## Acceptance rule

An output passes only when Lina's identity, product geometry, product count, product colour and the evidence-supported viewing angle all pass. A visually attractive substitute is a failure.

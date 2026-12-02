import test from 'node:test'
import assert from 'node:assert/strict'
import type {FashionOutfitReview} from '../src/engines/fashion/fashion-outfit-review'
import {planLinaFashionVideo} from '../src/engines/fashion/lina-v2-video'

const image = `data:image/jpeg;base64,${Buffer.from('fashion-image-fixture').toString('base64')}`
const pass: FashionOutfitReview = {verdict: 'pass', confidence: 'high', identity: 'match', product: 'match', anatomy: 'valid', view: 'supported', issues: []}

test('approved apparel sources produce two eight-second clips with three complementary ingredients', () => {
  const plan = planLinaFashionVideo({
    productKind: 'apparel',
    sellerViews: ['front'],
    sellerProductImage: image,
    hero: {imageUrl: image, shot: 'full_body_front', planSignature: 'a'.repeat(64), review: pass},
    detail: {imageUrl: image, shot: 'half_body_front', planSignature: 'b'.repeat(64), review: pass},
  })
  assert.equal(plan.ready, true)
  assert.equal(plan.durationSec, 16)
  assert.deepEqual(plan.clips.map(clip => clip.durationSec), [8, 8])
  assert.deepEqual(plan.clips.map(clip => clip.id), ['hero', 'detail'])
  for (const clip of plan.clips) {
    assert.deepEqual(clip.ingredients.map(item => item.role), ['approved_outfit', 'seller_product', 'lina_identity'])
    assert.equal(clip.ingredients.length, 3)
    assert.ok(clip.ingredients.some(item => item.image.endsWith('face-front-neutral.jpg')))
    assert.ok(!clip.ingredients.some(item => /body-|hand-natural/u.test(item.image)), 'pose anchors do not compete with the approved outfit in Vids')
    assert.match(clip.prompt, /do not collage, crossfade or transform/iu)
  }
  assert.match(plan.clips[0].prompt, /subtle weight shift.*one small relaxed forward step.*slightly angle the shoulders/iu)
  assert.match(plan.clips[1].prompt, /Shift body weight once/iu)
})

test('video planning blocks unreviewed outfits and unsupported seller evidence', () => {
  const review: FashionOutfitReview = {...pass, verdict: 'review', confidence: 'low'}
  const blocked = planLinaFashionVideo({
    productKind: 'apparel', sellerViews: ['front'], sellerProductImage: image,
    hero: {imageUrl: image, shot: 'full_body_front', planSignature: 'a'.repeat(64), review},
    detail: {imageUrl: image, shot: 'half_body_front', planSignature: 'b'.repeat(64), review: pass},
  })
  assert.equal(blocked.ready, false)
  assert.ok(blocked.issues.includes('HERO_OUTFIT_NOT_APPROVED'))
  assert.deepEqual(blocked.clips, [])

  const side = planLinaFashionVideo({
    productKind: 'apparel', sellerViews: ['side'], sellerProductImage: image,
    hero: {imageUrl: image, shot: 'full_body_front', planSignature: 'c'.repeat(64), review: pass},
    detail: {imageUrl: image, shot: 'half_body_front', planSignature: 'd'.repeat(64), review: pass},
  })
  assert.equal(side.ready, false)
  assert.ok(side.issues.some(issue => issue.includes('MISSING_SELLER_VIEW:front')))
})

test('Veo fashion prompt enforces 6 production sections and preserves full-body framing without forced close-up', () => {
  const plan = planLinaFashionVideo({
    productKind: 'apparel',
    sellerViews: ['front'],
    sellerProductImage: image,
    hero: {imageUrl: image, shot: 'full_body_front', planSignature: 'e'.repeat(64), review: pass},
    detail: {imageUrl: image, shot: 'full_body_front', planSignature: 'f'.repeat(64), review: pass},
    verifiedVisibleDetails: ['Cổ bẹt vai vạt chéo', 'Nhún eo tôn dáng'],
  })

  assert.equal(plan.ready, true)
  assert.equal(plan.clips.length, 2)

  for (const clip of plan.clips) {
    // Ingredient roles
    assert.match(clip.prompt, /Ingredient image 0 is the exact first-frame and primary composition source/i)
    assert.match(clip.prompt, /Ingredient image 1 only verifies garment fidelity/i)
    assert.match(clip.prompt, /Ingredient image 2 only verifies Lina face identity/i)
    assert.doesNotMatch(clip.prompt, /sole visual source of truth/i)

    // 1. Reference continuity
    assert.match(clip.prompt, /REFERENCE CONTINUITY:/)
    assert.match(clip.prompt, /exact first-frame and primary composition source/i)
    assert.match(clip.prompt, /Continue directly from the pose already visible in the reference frame without resetting/i)

    // 2. Camera / framing matching source framing (full-body overall showcase, static or near-static)
    assert.match(clip.prompt, /CAMERA \/ FRAMING:/)
    assert.match(clip.prompt, /One continuous vertical 9:16 shot, exactly 8 seconds, static or near-static camera/i)
    assert.match(clip.prompt, /preserves full-body framing by default/i)

    // 3. Primary action
    assert.match(clip.prompt, /PRIMARY ACTION:/)
    assert.match(clip.prompt, /No speech or lip movement/i)

    // 4. Product / fashion focus
    assert.match(clip.prompt, /PRODUCT FOCUS:/)
    assert.match(clip.prompt, /Garment fidelity is highest priority over dramatic motion/i)
    assert.match(clip.prompt, /Do not invent fabric texture, extra seams, buttons, closures, or accessories/i)
    assert.match(clip.prompt, /Cổ bẹt vai vạt chéo/)
    assert.match(clip.prompt, /Nhún eo tôn dáng/)

    // 5. Payoff / end state
    assert.match(clip.prompt, /PAYOFF \/ END STATE:/)
    assert.match(clip.prompt, /hold the final readable pose for the last 1\.5 seconds/i)

    // 6. Negative constraints
    assert.match(clip.prompt, /NEGATIVE CONSTRAINTS:/)
    assert.match(clip.prompt, /No camera zoom, no camera panning, no close-up cuts/i)
  }

  // Detail clip with full_body_front framing uses natural weight shift showcase instead of forced close-up
  assert.match(plan.clips[1].prompt, /Shift body weight once between the feet while keeping the product fully readable/i)
})

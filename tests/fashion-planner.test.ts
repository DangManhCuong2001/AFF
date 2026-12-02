import test from 'node:test'
import assert from 'node:assert/strict'
import {
  generateFashionAffiliateScript,
  type FashionProductKind,
} from '../src/engines/fashion/fashion-planner'

test('generateFashionAffiliateScript creates structured 16-second plan with 2 scenes for apparel', () => {
  const script = generateFashionAffiliateScript({
    productName: 'Váy hoa nhí cổ V',
    productKind: 'apparel',
    price: '199.000',
    concept: 'fit-hack',
    verifiedVisibleDetails: ['cổ V', 'tay lỡ'],
  })

  assert.equal(script.productName, 'Váy hoa nhí cổ V')
  assert.equal(script.productKind, 'apparel')
  assert.equal(script.scenes.length, 2)
  assert.equal(script.scenes[0].durationSec, 8)
  assert.equal(script.scenes[1].durationSec, 8)

  // Scene 1: Hero & Hook
  assert.equal(script.scenes[0].id, 'hero')
  assert.equal(script.scenes[0].shot, 'full_body_front')
  assert.ok(script.scenes[0].hookHeadline)
  assert.ok(script.scenes[0].spokenNarration.includes('cổ V'))

  // Scene 2: Detail & CTA
  assert.equal(script.scenes[1].id, 'detail')
  assert.equal(script.scenes[1].shot, 'half_body_front')
  assert.ok(script.scenes[1].spokenNarration.includes('199.000'))
  assert.ok(script.ctaText.includes('giỏ hàng'))
})

test('generateFashionAffiliateScript adapts default detail shot per product kind', () => {
  const testCases: Array<{kind: FashionProductKind; expectedDetail: string}> = [
    {kind: 'bag', expectedDetail: 'hand_detail'},
    {kind: 'watch', expectedDetail: 'hand_detail'},
    {kind: 'jewelry', expectedDetail: 'face_detail'},
    {kind: 'eyewear', expectedDetail: 'face_detail'},
    {kind: 'hair_accessory', expectedDetail: 'face_detail'},
    {kind: 'shoes', expectedDetail: 'half_body_front'},
  ]

  for (const tc of testCases) {
    const s = generateFashionAffiliateScript({
      productName: `Test ${tc.kind}`,
      productKind: tc.kind,
      concept: 'must-have',
    })
    assert.equal(s.scenes[0].shot, 'full_body_front')
    assert.equal(s.scenes[1].shot, tc.expectedDetail)
    assert.ok(s.scenes[0].motionDirection.length > 5)
    assert.ok(s.scenes[1].motionDirection.length > 5)
  }
})


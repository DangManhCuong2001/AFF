import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import sharp from 'sharp'
import {parseFashionOutfitReview, type FashionOutfitReview} from '../src/engines/fashion/fashion-outfit-review'
import {planLinaOutfitImage} from '../src/engines/fashion/lina-v2'
import {reviewFashionOutfit} from '../src/lib/ai/fashion-outfit-review'

const pass: FashionOutfitReview = {
  verdict: 'pass', confidence: 'high', identity: 'match', product: 'match', anatomy: 'valid', view: 'supported', issues: [],
}

test('fashion review parser never promotes uncertainty or a visible mismatch', () => {
  assert.equal(parseFashionOutfitReview(pass).verdict, 'pass')
  assert.equal(parseFashionOutfitReview({...pass, confidence: 'low'}).verdict, 'review')
  assert.equal(parseFashionOutfitReview({...pass, product: 'unclear'}).verdict, 'review')
  assert.equal(parseFashionOutfitReview({...pass, identity: 'drift', verdict: 'pass', issues: [{kind: 'identity', detail: 'Khuôn mặt khác anchor.'}]}).verdict, 'reject')
  assert.equal(parseFashionOutfitReview({...pass, anatomy: 'invalid', verdict: 'pass', issues: []}).verdict, 'review', 'a rejection needs concrete evidence')
})

test('fashion outfit review compares seller, Lina identity and candidate once for concurrent requests', async () => {
  const seller = await sharp({create: {width: 44, height: 44, channels: 3, background: '#c6a987'}}).jpeg().toBuffer()
  const candidate = await sharp({create: {width: 48, height: 64, channels: 3, background: '#d8cbbd'}}).jpeg().toBuffer()
  const sellerUrl = `data:image/jpeg;base64,${seller.toString('base64')}`
  const candidateUrl = `data:image/jpeg;base64,${candidate.toString('base64')}`
  const plan = planLinaOutfitImage({shot: 'full_body_front', productKind: 'apparel', sellerViews: ['front']})
  const signature = createHash('sha256').update(String(Date.now())).update(candidate).digest('hex')
  const originalFetch = global.fetch
  const oldKey = process.env.GEMINI_API_KEY
  process.env.GEMINI_API_KEY = 'fashion-review-test-key'
  let calls = 0
  let imageParts = 0
  global.fetch = (async (_input: string | URL | Request, init?: RequestInit) => {
    calls++
    const body = JSON.parse(String(init?.body))
    imageParts = body.contents[0].parts.filter((part: {inlineData?: unknown}) => part.inlineData).length
    return new Response(JSON.stringify({candidates: [{content: {parts: [{text: JSON.stringify(pass)}]}}]}), {status: 200, headers: {'Content-Type': 'application/json'}})
  }) as typeof fetch
  try {
    const reports = await Promise.all([
      reviewFashionOutfit(plan, sellerUrl, candidateUrl, signature),
      reviewFashionOutfit(plan, sellerUrl, candidateUrl, signature),
    ])
    assert.deepEqual(reports, [pass, pass])
    assert.equal(calls, 1)
    assert.equal(imageParts, 3, 'seller + Lina identity + generated outfit')
  } finally {
    global.fetch = originalFetch
    if (oldKey === undefined) delete process.env.GEMINI_API_KEY
    else process.env.GEMINI_API_KEY = oldKey
  }
})

test('invalid fashion review images fail before Gemini', async () => {
  const plan = planLinaOutfitImage({shot: 'full_body_front', productKind: 'apparel', sellerViews: ['front']})
  const originalFetch = global.fetch
  let calls = 0
  global.fetch = (async () => {calls++; throw new Error('must not call')}) as typeof fetch
  try {
    await assert.rejects(reviewFashionOutfit(plan, 'invalid', 'invalid', 'a'.repeat(64)), /INVALID_FASHION_REVIEW_IMAGE/u)
    assert.equal(calls, 0)
  } finally {global.fetch = originalFetch}
})

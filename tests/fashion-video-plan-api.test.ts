import test from 'node:test'
import assert from 'node:assert/strict'
import {NextRequest} from 'next/server'
import {createFashionReviewAttestation} from '../src/engines/fashion/fashion-attestation'
import {POST} from '../src/app/api/fashion/video/plan/route'

const endpoint = 'http://localhost/api/fashion/video/plan'
const request = (body: unknown) => new NextRequest(endpoint, {
  method: 'POST',
  headers: {'Content-Type': 'application/json', origin: 'http://localhost'},
  body: JSON.stringify(body),
})

const sampleImage = (content: string) =>
  `data:image/jpeg;base64,${Buffer.from(content).toString('base64')}`

const heroImage = sampleImage('hero-outfit-candidate-bytes')
const detailImage = sampleImage('detail-outfit-candidate-bytes')
const sellerImage = sampleImage('seller-original-product-bytes')

const heroSig = '1'.repeat(64)
const detailSig = '2'.repeat(64)

const passReview = {
  verdict: 'pass' as const,
  confidence: 'high' as const,
  identity: 'match' as const,
  product: 'match' as const,
  anatomy: 'valid' as const,
  view: 'supported' as const,
  issues: [],
}

test('fashion video plan API rejects un-attested or forged outfits with 403', async () => {
  const forgedHeroAttestation = 'invalid.attestation.token'
  const detailAttestation = createFashionReviewAttestation({
    candidateImageUrl: detailImage,
    planSignature: detailSig,
    verdict: 'pass',
  })

  const response = await POST(request({
    productKind: 'apparel',
    sellerViews: ['front'],
    sellerProductImage: sellerImage,
    hero: {
      imageUrl: heroImage,
      shot: 'full_body_front',
      planSignature: heroSig,
      review: passReview,
      attestation: forgedHeroAttestation,
    },
    detail: {
      imageUrl: detailImage,
      shot: 'half_body_front',
      planSignature: detailSig,
      review: passReview,
      attestation: detailAttestation,
    },
  }))

  assert.equal(response.status, 403)
  const body = await response.json()
  assert.equal(body.error, 'HERO_ATTESTATION_INVALID')
})

test('fashion video plan API verifies attestations, resolves anchor paths to data URLs and generates bridge jobs', async () => {
  const heroAttestation = createFashionReviewAttestation({
    candidateImageUrl: heroImage,
    planSignature: heroSig,
    verdict: 'pass',
  })
  const detailAttestation = createFashionReviewAttestation({
    candidateImageUrl: detailImage,
    planSignature: detailSig,
    verdict: 'pass',
  })

  const response = await POST(request({
    productKind: 'apparel',
    sellerViews: ['front'],
    sellerProductImage: sellerImage,
    hero: {
      imageUrl: heroImage,
      shot: 'full_body_front',
      planSignature: heroSig,
      review: passReview,
      attestation: heroAttestation,
    },
    detail: {
      imageUrl: detailImage,
      shot: 'half_body_front',
      planSignature: detailSig,
      review: passReview,
      attestation: detailAttestation,
    },
  }))

  assert.equal(response.status, 200)
  const data = await response.json()
  assert.equal(data.status, 'ready')
  assert.equal(data.plan.ready, true)
  assert.equal(data.plan.durationSec, 16)
  assert.equal(data.plan.clips.length, 2)

  // Verify bridge jobs
  assert.equal(data.bridgeJobs.length, 2)
  for (const job of data.bridgeJobs) {
    assert.equal(job.engine, 'fashion-ingredients')
    assert.equal(job.kind, 'generate')
    assert.equal(job.confirmGeneration, true)
    assert.equal(job.images.length, 3)
    // All 3 images should be data URLs (resolved identity anchor should no longer be a relative path)
    for (const img of job.images) {
      assert.ok(img.startsWith('data:image/'), 'Every ingredient image must be a valid data URL')
    }
    assert.match(job.prompt, /do not collage, crossfade or transform/iu)
  }
})


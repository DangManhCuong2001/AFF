import test from 'node:test'
import assert from 'node:assert/strict'
import {NextRequest} from 'next/server'
import sharp from 'sharp'
import {POST} from '../src/app/api/fashion/outfit/route'

const endpoint = 'http://localhost/api/fashion/outfit'
const request = (body: unknown) => new NextRequest(endpoint, {
  method: 'POST',
  headers: {'Content-Type': 'application/json'},
  body: JSON.stringify(body),
})

const baseBody = (dataUrl: string) => ({
  productKind: 'apparel',
  shot: 'full_body_front',
  sellerViews: ['front'],
  verifiedVisibleDetails: ['Áo kem, cổ tròn, tay ngắn'],
  productReference: {assetId: 'seller-front', dataUrl},
})

test('fashion outfit API validates independently and blocks unsupported seller views before provider use', async () => {
  const invalid = await POST(request({category: 'home'}))
  assert.equal(invalid.status, 400)
  assert.deepEqual((await invalid.json()).issues, ['INVALID_REQUEST'])

  let providerCalls = 0
  const originalFetch = global.fetch
  global.fetch = (async () => {providerCalls++; throw new Error('provider must not run')}) as typeof fetch
  try {
    const blocked = await POST(request({
      ...baseBody('data:image/png;base64,YWJj'),
      shot: 'side_left',
      sellerViews: ['front'],
    }))
    assert.equal(blocked.status, 422)
    const body = await blocked.json()
    assert.equal(body.status, 'blocked')
    assert.deepEqual(body.issues, ['MISSING_SELLER_VIEW:side'])
    assert.equal(providerCalls, 0)
  } finally {
    global.fetch = originalFetch
  }
})

test('fashion outfit API sends seller, identity and pose references to the isolated Cloudflare provider', async () => {
  const jpeg = await sharp({create: {width: 64, height: 64, channels: 3, background: '#d8c4b4'}}).jpeg().toBuffer()
  const dataUrl = `data:image/jpeg;base64,${jpeg.toString('base64')}`
  const originalFetch = global.fetch
  const oldAccount = process.env.CLOUDFLARE_ACCOUNT_ID
  const oldToken = process.env.CLOUDFLARE_API_TOKEN
  process.env.CLOUDFLARE_ACCOUNT_ID = 'a'.repeat(32)
  process.env.CLOUDFLARE_API_TOKEN = 'fashion-test-token'
  let submitted: FormData | undefined
  global.fetch = (async (_input: string | URL | Request, init?: RequestInit) => {
    submitted = init?.body as FormData
    return new Response(JSON.stringify({success: true, result: {image: jpeg.toString('base64')}}), {
      status: 200,
      headers: {'Content-Type': 'application/json'},
    })
  }) as typeof fetch
  try {
    const response = await POST(request(baseBody(dataUrl)))
    assert.equal(response.status, 200)
    const body = await response.json()
    assert.equal(body.status, 'generated')
    assert.equal(body.provider, 'cloudflare')
    assert.match(body.imageUrl, /^data:image\/jpeg;base64,/u)
    assert.match(body.planSignature, /^[a-f0-9]{64}$/u)
    assert.deepEqual(body.anchors.identity, ['/lina-v2-character-pack/anchors/face-front-neutral.jpg'])
    assert.deepEqual(body.anchors.pose, ['/lina-v2-character-pack/anchors/body-front.jpg'])
    assert.ok(submitted)
    assert.equal(submitted!.get('width'), '1080')
    assert.equal(submitted!.get('height'), '1920')
    assert.ok(submitted!.get('input_image_0') instanceof Blob)
    assert.ok(submitted!.get('input_image_1') instanceof Blob)
    assert.ok(submitted!.get('input_image_2') instanceof Blob)
    assert.equal(submitted!.get('input_image_3'), null)
    assert.match(String(submitted!.get('prompt')), /Input image 0 is the authoritative seller product image/u)
    assert.match(String(submitted!.get('prompt')), /clean neutral studio background/u)
  } finally {
    global.fetch = originalFetch
    if (oldAccount === undefined) delete process.env.CLOUDFLARE_ACCOUNT_ID
    else process.env.CLOUDFLARE_ACCOUNT_ID = oldAccount
    if (oldToken === undefined) delete process.env.CLOUDFLARE_API_TOKEN
    else process.env.CLOUDFLARE_API_TOKEN = oldToken
  }
})

test('fashion back shot omits every front-face identity reference', async () => {
  const jpeg = await sharp({create: {width: 48, height: 48, channels: 3, background: '#c8b5a5'}}).jpeg().toBuffer()
  const dataUrl = `data:image/jpeg;base64,${jpeg.toString('base64')}`
  const originalFetch = global.fetch
  const oldAccount = process.env.CLOUDFLARE_ACCOUNT_ID
  const oldToken = process.env.CLOUDFLARE_API_TOKEN
  process.env.CLOUDFLARE_ACCOUNT_ID = 'b'.repeat(32)
  process.env.CLOUDFLARE_API_TOKEN = 'fashion-test-token'
  let submitted: FormData | undefined
  global.fetch = (async (_input: string | URL | Request, init?: RequestInit) => {
    submitted = init?.body as FormData
    return new Response(JSON.stringify({success: true, result: {image: jpeg.toString('base64')}}), {status: 200, headers: {'Content-Type': 'application/json'}})
  }) as typeof fetch
  try {
    const response = await POST(request({...baseBody(dataUrl), shot: 'back', sellerViews: ['back']}))
    assert.equal(response.status, 200)
    const body = await response.json()
    assert.deepEqual(body.anchors.identity, [])
    assert.deepEqual(body.anchors.pose, ['/lina-v2-character-pack/anchors/body-back.jpg'])
    assert.ok(submitted!.get('input_image_0') instanceof Blob)
    assert.ok(submitted!.get('input_image_1') instanceof Blob)
    assert.equal(submitted!.get('input_image_2'), null)
    assert.doesNotMatch(String(submitted!.get('prompt')), /defines Lina's identity/u)
    assert.match(String(submitted!.get('prompt')), /face must remain fully hidden/iu)
  } finally {
    global.fetch = originalFetch
    if (oldAccount === undefined) delete process.env.CLOUDFLARE_ACCOUNT_ID
    else process.env.CLOUDFLARE_ACCOUNT_ID = oldAccount
    if (oldToken === undefined) delete process.env.CLOUDFLARE_API_TOKEN
    else process.env.CLOUDFLARE_API_TOKEN = oldToken
  }
})

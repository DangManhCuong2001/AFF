/**
 * Live Production Smoke Test for https://www.vipee.io.vn
 * Verifies all pages, Supabase PostgreSQL connectivity, input validation guards,
 * and full Product Catalog CRUD (with automatic cleanup).
 */
import assert from 'node:assert/strict'

const BASE = (process.env.SMOKE_BASE_URL || 'https://www.vipee.io.vn').replace(/\/+$/, '')

async function check(name, fn) {
  const t0 = Date.now()
  try {
    await fn()
    console.log(`✔ ${name} (${Date.now() - t0}ms)`)
  } catch (err) {
    console.error(`✖ ${name} (${Date.now() - t0}ms):`, err instanceof Error ? err.message : err)
    process.exitCode = 1
  }
}

async function main() {
  console.log(`\nRunning Live Production Smoke Suite against ${BASE}\n`)

  // 1. All core pages return HTTP 200 without Next.js error boundary
  for (const route of ['/', '/create', '/products', '/products/detail', '/dashboard']) {
    await check(`PAGE GET ${route} -> 200 OK`, async () => {
      const res = await fetch(`${BASE}${route}`, {cache: 'no-store'})
      assert.equal(res.status, 200, `Expected 200, got ${res.status}`)
      const html = await res.text()
      assert.ok(!html.includes('__next_error__'), `Next.js error boundary rendered on ${route}`)
    })
  }

  // 2. Dashboard API connected to real Supabase PostgreSQL
  await check('API GET /api/ops/dashboard -> 200 & Supabase PostgreSQL', async () => {
    const res = await fetch(`${BASE}/api/ops/dashboard`, {cache: 'no-store'})
    assert.equal(res.status, 200)
    const data = await res.json()
    assert.equal(data.storageMode, 'supabase', `Expected supabase, got ${data.storageMode}`)
    assert.ok(Array.isArray(data.projects))
    assert.ok(Array.isArray(data.recentLogs))
  })

  // 3. Products API connected to Supabase
  await check('API GET /api/products -> 200 & Supabase PostgreSQL', async () => {
    const res = await fetch(`${BASE}/api/products`, {cache: 'no-store'})
    assert.equal(res.status, 200)
    const data = await res.json()
    assert.equal(data.storageMode, 'supabase')
    assert.ok(Array.isArray(data.products))
  })

  // 4. Input validation guards reject malformed payloads cleanly (HTTP 400)
  await check('SECURITY/VALIDATION: POST/PATCH/DELETE /api/products reject bad inputs with 400', async () => {
    const r1 = await fetch(`${BASE}/api/products`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({productName: '   '}),
    })
    assert.equal(r1.status, 400)

    const r2 = await fetch(`${BASE}/api/products`, {
      method: 'PATCH',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({id: 'not-a-uuid', productName: 'Test'}),
    })
    assert.equal(r2.status, 400)

    const r3 = await fetch(`${BASE}/api/products?id=not-a-uuid`, {method: 'DELETE'})
    assert.equal(r3.status, 400)
  })

  // 5. Full Product Catalog CRUD round-trip on live Supabase (with guaranteed cleanup)
  await check('E2E CRUD: POST -> GET detail -> PATCH -> DELETE /api/products (cleaned up)', async () => {
    const uniqueName = `Smoke Test Product ${Date.now()}`
    let createdId = ''
    try {
      const createRes = await fetch(`${BASE}/api/products`, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          productName: uniqueName,
          category: 'home',
          priceVnd: 199000,
        }),
      })
      assert.equal(createRes.status, 200, `Create failed: ${createRes.status}`)
      const created = await createRes.json()
      createdId = created.product?.id
      assert.ok(createdId, 'Missing created catalog product UUID')

      const detailRes = await fetch(`${BASE}/api/products/detail?id=${encodeURIComponent(createdId)}`, {
        cache: 'no-store',
      })
      assert.equal(detailRes.status, 200)
      const detail = await detailRes.json()
      assert.equal(detail.product?.productName, uniqueName)

      const patchRes = await fetch(`${BASE}/api/products`, {
        method: 'PATCH',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          id: createdId,
          productName: `${uniqueName} Updated`,
          category: 'home',
          priceVnd: 249000,
        }),
      })
      assert.equal(patchRes.status, 200)
      const patched = await patchRes.json()
      assert.equal(patched.product?.priceVnd, 249000)
    } finally {
      if (createdId) {
        const delRes = await fetch(`${BASE}/api/products?id=${encodeURIComponent(createdId)}`, {
          method: 'DELETE',
        })
        assert.equal(delRes.status, 200, 'Cleanup DELETE failed')
      }
    }
  })

  // 6. TikTok Status endpoint responds cleanly
  await check('API GET /api/tiktok/status -> 200 OK', async () => {
    const res = await fetch(`${BASE}/api/tiktok/status`, {cache: 'no-store'})
    assert.equal(res.status, 200)
    const data = await res.json()
    assert.equal(typeof data.connected, 'boolean')
  })

  // 7. TikTok Shop URL import smoke test (Fujihome Air Fryer)
  await check('API POST /api/products/import-url (Fujihome Air Fryer) -> 200 & no bogus 7000 price', async () => {
    const res = await fetch(`${BASE}/api/products/import-url`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        url: 'https://www.tiktok.com/view/product/1730643043426011694?_d=df0gal7kgiclc9&_svg=1&og_info=%7B%22title%22%3A%22N%E1%BB%93i+Chi%C3%AAn+Kh%C3%B4ng+D%E1%BA%A7u+Fujihome+A10DG%2C+A10DG2+10L%C3%ADt%22%2C%22image%22%3A%22https%3A%2F%2Fp16-oec-sg.ibyteimg.com%2Ftos-alisg-i-aphluv4xwc-sg%2Fbb42252be8614049a15a0aad30674664~tplv-aphluv4xwc-resize-webp%3A260%3A260.webp%22%7D',
      }),
    })
    assert.equal(res.status, 200)
    const data = await res.json()
    assert.equal(data.success, true)
    assert.match(data.product?.name || '', /Fujihome/i)
    assert.notEqual(String(data.product?.price || ''), '7000', 'Bogus 7000 price returned!')
    assert.ok((data.product?.assets?.length || 0) >= 1, 'Expected at least 1 product image')
  })

  if (process.exitCode) {
    console.error('\n❌ Some production smoke checks FAILED.')
  } else {
    console.log('\n✅ All live production smoke checks PASSED!\n')
  }
}

void main()


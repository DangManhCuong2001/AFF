import test from 'node:test'
import assert from 'node:assert/strict'
import {NextRequest} from 'next/server'
import {POST} from '../src/app/api/fashion/script/route'

const endpoint = 'http://localhost/api/fashion/script'
const request = (body: unknown) =>
  new NextRequest(endpoint, {
    method: 'POST',
    headers: {'Content-Type': 'application/json', origin: 'http://localhost'},
    body: JSON.stringify(body),
  })

test('fashion script API validates input and returns 16-second affiliate script', async () => {
  const response = await POST(
    request({
      productName: 'Túi kẹp nách da bò',
      productKind: 'bag',
      price: '280.000',
      concept: 'must-have',
      verifiedVisibleDetails: ['khóa kim loại vàng', 'dây da nâu'],
    }),
  )

  assert.equal(response.status, 200)
  const data = await response.json()
  assert.equal(data.status, 'success')
  assert.equal(data.script.productName, 'Túi kẹp nách da bò')
  assert.equal(data.script.productKind, 'bag')
  assert.equal(data.script.scenes.length, 2)
  assert.equal(data.script.scenes[0].shot, 'full_body_front')
  assert.equal(data.script.scenes[1].shot, 'hand_detail')
  assert.ok(data.script.hookHeadline)
  assert.ok(data.script.ctaText.includes('giỏ hàng'))
})

test('fashion script API rejects empty product name with 400', async () => {
  const response = await POST(
    request({
      productName: '',
      productKind: 'bag',
    }),
  )

  assert.equal(response.status, 400)
  const data = await response.json()
  assert.equal(data.error, 'INVALID_REQUEST')
})


import test from 'node:test'
import assert from 'node:assert/strict'
import {analyzeProductForVideo} from '../src/lib/ai/product-video-analysis'
import {readImageInsights} from '../src/lib/ai/gemini'
import {planAdaptiveVideo} from '../src/engines/planning/AdaptiveVideoPlanner'
import {planVidsShots} from '../src/lib/video/vids-plan'
import type {ProductInput} from '../src/engines/core/types'

const product: ProductInput = {id: 'two-stage', name: 'Bộ dao A', category: 'home', description: 'CHĂM SÓC KHÁCH HÀNG:\nBảo hành 1 năm\nHoàn trả 15 ngày', assets: [{id: 'main', type: 'PRODUCT_IMAGE', url: '/product.jpg'}]}
const images = [{assetId: 'main', dataUrl: 'data:image/jpeg;base64,YWJj'}]
const focus = 'image-main-detail-1'
const interaction = {action: 'lift', targetDetail: 2, contact: 'handle', mobility: 'handheld', arrangement: 'separate', confidence: 'high', prop: 'none'}
const vision = {images: [{interaction, assetId: 'main', role: 'primary', details: [{text: 'Bộ dao có tông màu kem'}, {text: 'Cán dao có đinh tán tròn'}], productBounds: {x: 20, y: 20, width: 60, height: 60}}]}
const copy = {
  recommendedAngle: 'features', focusFactId: focus, images: [],
  messagePlan: {viewerNeed: 'Bạn đang tìm bộ dao màu kem?', answer: 'Bộ dao này có tông màu kem.', evidenceIds: [focus]},
  buyerQuestion: {text: 'Tông màu kem có đúng màu bạn muốn?', evidenceIds: [focus]},
  hookCandidates: [
    {headline: 'Bộ dao màu kem', text: 'Bạn đang tìm bộ dao màu kem?', evidenceIds: [focus]},
    {headline: 'Tông màu kem', text: 'Bộ dao này có tông màu kem.', evidenceIds: [focus]},
    {headline: 'Chọn màu kem?', text: 'Tông màu kem này có hợp góc bếp bạn?', evidenceIds: [focus]},
  ],
  scenes: [
    {headline: 'Bộ dao màu kem', voice: 'Bạn đang tìm bộ dao màu kem?', assetId: 'main', evidenceIds: [focus]},
    {headline: 'Tông màu kem', voice: 'Bộ dao này có tông màu kem.', assetId: 'main', evidenceIds: [focus]},
    {headline: 'Đinh tán tròn', voice: 'Cán dao có những đinh tán tròn.', assetId: 'main', evidenceIds: ['image-main-detail-2']},
    {headline: 'Xem bộ dao màu kem', voice: 'Nhấn sản phẩm để xem bộ dao màu kem.', assetId: 'main', evidenceIds: [focus], ctaLabel: 'Xem bộ dao màu kem'},
  ],
}
const response = (value: unknown) => new Response(JSON.stringify({candidates: [{finishReason: 'STOP', content: {parts: [{text: JSON.stringify(value)}]}}]}))
async function mocked(run: (count: () => number) => Promise<void>, reply: (call: number, init?: RequestInit) => Response) {
  const original = globalThis.fetch
  let count = 0
  globalThis.fetch = async (_url, init) => reply(++count, init)
  try {await run(() => count)} finally {globalThis.fetch = original}
}

test('The production workflow reads photos before writing and restricts hooks/CTA/body to canonical source IDs', async () => {
  await mocked(async count => {
    const result = await analyzeProductForVideo(product, 'mock-key', 22, {images})
    assert.equal(count(), 2)
    assert.equal(result.contentPlan.aiStatus?.state, 'completed')
    assert.deepEqual(result.contentPlan.aiStatus?.attempts?.map(attempt => attempt.stage), ['vision', 'copy'])
    assert.equal(result.contentPlan.aiStatus?.attachedImages, 1)
    assert.deepEqual(result.contentPlan.copySources, {hooks: 'gemini', script: 'gemini', cta: 'gemini'})
    assert.equal(result.contentPlan.focusFactId, focus)
    assert.equal(result.strategy.cta, copy.scenes.at(-1)!.voice)
    assert.doesNotMatch(result.creativePlan.story, /bảo hành|hoàn trả|chăm sóc/i)
    assert.equal(result.contentPlan.images[0].source, 'vision')
    assert.deepEqual(result.contentPlan.images[0].interaction, interaction)
    const shots = planVidsShots(product, result.storyboard.scenes, result.contentPlan.images)
    assert.match(shots[0].prompt, /visible handle/)
    assert.ok(shots[0].identityNotes?.includes('Cán dao có đinh tán tròn'))
    assert.ok(result.contentPlan.facts.every(fact => !fact.text.includes('lift')), 'staging evidence is not an advertised product fact')
    assert.ok(result.contentPlan.warnings.every(warning => !warning.includes('Chưa có ảnh hợp lệ')))
  }, (call, init) => {
    const body = JSON.parse(String(init?.body))
    const schema = body.generationConfig.responseFormat.text.schema
    if (call === 1) {
      assert.ok(schema.properties.images.items.required.includes('interaction'))
      assert.deepEqual(schema.properties.images.items.properties.interaction.properties.action.enum, ['pick-place', 'lift', 'place', 'touch', 'point'])
      assert.match(body.contents[0].parts[0].text, /không tra thao tác theo tên nhóm hàng/)
      assert.equal(body.contents[0].parts.filter((part: {inlineData?: unknown}) => part.inlineData).length, 1)
      return response(vision)
    }
    assert.equal(body.contents[0].parts.filter((part: {inlineData?: unknown}) => part.inlineData).length, 0)
    assert.match(body.contents[0].parts[0].text, /image-main-detail-1/)
    assert.deepEqual(schema.properties.focusFactId.enum, [focus])
    assert.deepEqual(schema.properties.hookCandidates.items.properties.evidenceIds.items.enum, [focus])
    assert.deepEqual(schema.properties.cta.properties.evidenceIds.items.enum, [focus])
    assert.equal(schema.properties.scenes.prefixItems, undefined)
    assert.ok(schema.properties.scenes.items.properties.evidenceIds.items.enum.includes(focus))
    assert.ok(schema.properties.scenes.items.properties.evidenceIds.items.enum.includes('image-main-detail-2'))
    assert.equal(schema.properties.images.maxItems, 0)
    return response(copy)
  })
})

test('Vision quota/auth failures stop before writing and never expose the provider body or key', async () => {
  for (const status of [429, 403]) await mocked(async count => {
    const result = await analyzeProductForVideo(product, 'mock-key', 22, {images})
    assert.equal(count(), 1)
    assert.equal(result.contentPlan.aiStatus?.reason, status === 429 ? 'quota' : 'auth')
    assert.doesNotMatch(JSON.stringify(result), /private provider body|mock-key/)
    assert.doesNotMatch(result.creativePlan.story, /bảo hành|hoàn trả|chăm sóc/i)
  }, () => new Response('private provider body mock-key', {status}))
})

test('Copy failures retain the validated image details and identify the failed stage', async () => {
  await mocked(async count => {
    const result = await analyzeProductForVideo(product, 'mock-key', 22, {images})
    assert.equal(count(), 2)
    assert.equal(result.contentPlan.aiStatus?.reason, 'quota')
    assert.equal(result.contentPlan.aiStatus?.attachedImages, 1)
    assert.equal(result.contentPlan.images[0].source, 'vision')
    assert.deepEqual(result.contentPlan.images[0].interaction, interaction)
    const shots = planVidsShots(product, result.storyboard.scenes, result.contentPlan.images)
    assert.match(shots[0].prompt, /visible handle/)
    assert.ok(shots[0].identityNotes?.includes('Cán dao có đinh tán tròn'))
    assert.ok(result.contentPlan.facts.every(fact => !fact.text.includes('lift')), 'staging evidence is not an advertised product fact')
    assert.ok(result.contentPlan.facts.some(fact => fact.id === focus))
    assert.deepEqual(result.contentPlan.aiStatus?.attempts?.map(attempt => [attempt.stage, attempt.outcome]), [['vision', 'completed'], ['copy', 'quota']])
  }, call => call === 1 ? response(vision) : new Response('', {status: 429}))
})

test('Unverifiable image-only claims cannot become source facts for a second generation', async () => {
  await mocked(async count => {
    const result = await analyzeProductForVideo(product, 'mock-key', 22, {images})
    assert.equal(count(), 1)
    assert.equal(result.contentPlan.aiStatus?.reason, 'invalid-content')
    assert.equal(result.contentPlan.facts.length, 0)
  }, () => response({images: [{assetId: 'main', role: 'primary', details: [{text: 'Chất liệu inox cao cấp, cực kỳ tiện lợi'}]}]}))
})

test('Native Gemini edge coordinates convert to crop sizes instead of extending into the advertising footer', () => {
  const parsed = readImageInsights({images: [{assetId: 'main', role: 'primary', box_2d: [190, 200, 790, 680], details: [{text: 'Tay cầm màu kem', box_2d: [200, 350, 420, 520]}]}]}, images)
  assert.deepEqual(parsed[0].productBounds, {x: 20, y: 19, width: 48, height: 60})
  assert.deepEqual(parsed[0].details?.[0].focus, {x: 35, y: 20, width: 17, height: 22})
  const invalid = readImageInsights({images: [{assetId: 'main', role: 'primary', box_2d: [900, 200, 790, 680], details: [{text: 'Tay cầm màu kem'}]}]}, images)
  assert.equal(invalid[0].productBounds, undefined)
  assert.equal(invalid[0].details?.[0].text, 'Tay cầm màu kem')
})


test('invalid staging evidence is discarded independently and never shifts detail references', () => {
  const validDetails = [{text: 'Chén có viền xanh ở miệng'}, {text: 'Thân chén có họa tiết hoa nhỏ'}]
  const make = (value: unknown, details = validDetails) => readImageInsights({images: [{assetId: 'main', role: 'primary', details, interaction: value}]}, images)[0]
  assert.deepEqual(make(interaction).interaction, interaction)
  for (const bad of [{...interaction, targetDetail: 3}, {...interaction, action: 'pour'}, {...interaction, mobility: 'small'}, {...interaction, prompt: 'invent parts'}, {...interaction, confidence: 'maybe'}]) {
    const result = make(bad)
    assert.equal(result.interaction, undefined)
    assert.equal(result.details?.[0].text, validDetails[0].text, 'bad motion cannot discard useful image facts')
  }
  const rejectedDetail = {text: 'Chất liệu inox cao cấp, cực kỳ tiện lợi'}
  const validSecond = make(interaction, [rejectedDetail, validDetails[1]])
  assert.equal(validSecond.details?.[0].text, '')
  assert.equal(validSecond.interaction?.targetDetail, 2)
  assert.equal(make({...interaction, targetDetail: 1}, [rejectedDetail, validDetails[1]]).interaction, undefined)
})

test('a verbose target keeps its complete leading visual clause without losing its motion reference', () => {
  const text = 'Một con dao rời màu be nằm ở phía trước bên trái bộ giữ, có phần tay cầm được cầm bằng một tay'
  const result = readImageInsights({images: [{assetId: 'main', role: 'primary', details: [{text}], interaction: {...interaction, targetDetail: 1}}]}, images)[0]
  assert.equal(result.details?.[0].text, 'Một con dao rời màu be nằm ở phía trước bên trái bộ giữ')
  assert.equal(result.interaction?.targetDetail, 1)
  assert.doesNotMatch(result.details![0].text, /được cầm/)
  const rejected = readImageInsights({images: [{assetId: 'main', role: 'primary', details: [{text: 'Chất liệu inox cao cấp cực kỳ bền và tiện lợi, có thể cầm nhẹ để cho người xem thấy rõ toàn bộ chi tiết'}], box_2d: [10, 10, 900, 900], interaction: {...interaction, targetDetail: 1}}]}, images)[0]
  assert.equal(rejected.details?.[0].text, '')
  assert.equal(rejected.interaction, undefined)
})

test('Props and uncertain objects never become product facts or a motion target; detail indices stay stable', () => {
  const images = [{assetId: 'main', dataUrl: 'data:image/jpeg;base64,YWJj'}]
  const value = {images: [{assetId: 'main', role: 'primary', details: [
    {text: 'Khăn lau treo trên thanh phía trước', subject: 'context'},
    {text: 'Thanh treo ngang màu đen ở mặt trước', subject: 'product'},
    {text: 'Khung kệ sắt màu đen', subject: 'product'},
  ], interaction: {...interaction, targetDetail: 1}}]}
  const result = readImageInsights(value, images)
  assert.deepEqual(result[0].details?.map(detail => detail.text), ['', 'Thanh treo ngang màu đen ở mặt trước', 'Khung kệ màu đen'])
  assert.equal(result[0].interaction, undefined)
  const plan = planAdaptiveVideo({id: 'rack', name: 'Kệ để đồ', category: 'home', assets: [{id: 'main', type: 'PRODUCT_IMAGE', url: '/rack.jpg'}]}, 22, undefined, result)
  assert.deepEqual(plan.contentPlan.facts.map(fact => fact.id), ['image-main-detail-2', 'image-main-detail-3'])
  assert.doesNotMatch(plan.creativePlan.story, /Khăn lau|sắt/)
})

test('Transient Gemini HTTP 503 during vision retries and falls back to gemini-flash-latest without downgrading to backup plan', async () => {
  const original = globalThis.fetch
  const requestedUrls: string[] = []
  let call = 0
  globalThis.fetch = async (url) => {
    requestedUrls.push(String(url))
    call++
    if (call === 1 || call === 2) return new Response('Service Unavailable', {status: 503})
    if (call === 3) return response(vision)
    return response(copy)
  }
  try {
    const result = await analyzeProductForVideo(product, 'mock-key', 22, {images})
    assert.equal(result.contentPlan.aiStatus?.state, 'completed')
    assert.equal(requestedUrls.length, 4)
    assert.match(requestedUrls[0], /gemini-flash-lite-latest/)
    assert.match(requestedUrls[1], /gemini-flash-lite-latest/)
    assert.match(requestedUrls[2], /gemini-flash-latest/)
    assert.equal(result.contentPlan.aiStatus?.attempts?.[0]?.model, 'gemini-flash-latest')
  } finally {
    globalThis.fetch = original
  }
})

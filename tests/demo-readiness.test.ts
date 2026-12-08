import assert from 'node:assert/strict'
import test from 'node:test'
import {
  extractMetadataFromUrl,
  extractPriceFromText,
  extractTikTokShopProductId,
  extractUrlAndTitleHint,
} from '@/lib/tiktok-shop/import'
import {buildProductLibrary, productIdentity} from '@/lib/ops/products'
import {buildDashboardSnapshot} from '@/lib/ops/store'
import {estimateServiceCostVnd, SERVICE_META, type ApiUsageLogRecord, type VideoProjectRecord} from '@/lib/ops/types'
import {expandPromptForLongDuration} from '@/lib/video/veo-long-duration'

const FUJIHOME_TIKTOK_URL =
  'https://www.tiktok.com/view/product/1730643043426011694?_d=df0gal7kgiclc9&_svg=1&og_info=%7B%22title%22%3A%22N%E1%BB%93i+Chi%C3%AAn+Kh%C3%B4ng+D%E1%BA%A7u+Fujihome+A10DG%2C+A10DG2+10L%C3%ADt%22%2C%22image%22%3A%22https%3A%2F%2Fp16-oec-sg.ibyteimg.com%2Ftos-alisg-i-aphluv4xwc-sg%2Fbb42252be8614049a15a0aad30674664~tplv-aphluv4xwc-resize-webp%3A260%3A260.webp%22%7D'

test('TC-01: TikTok URL parser never extracts bogus 7000 price from _d=df0gal7kgiclc9 token', () => {
  assert.equal(extractPriceFromText(FUJIHOME_TIKTOK_URL), undefined)
  const hint = extractUrlAndTitleHint(FUJIHOME_TIKTOK_URL)
  assert.equal(hint.priceHint, undefined)
  assert.equal(extractTikTokShopProductId(FUJIHOME_TIKTOK_URL), '1730643043426011694')

  const meta = extractMetadataFromUrl(FUJIHOME_TIKTOK_URL)
  assert.match(meta.title || '', /Fujihome A10DG/i)
  assert.ok(meta.imageUrl?.startsWith('https://'))
  assert.equal(meta.price, undefined)
})

test('TC-02: Price parser extracts real Vietnamese share text prices cleanly', () => {
  assert.equal(extractPriceFromText('Nồi chiên Fujihome giá 1.490.000đ https://vt.tiktok.com/df0gal7k/'), 1490000)
  assert.equal(extractPriceFromText('Kệ rửa chén chỉ 159k https://vt.tiktok.com/abc/'), 159000)
  assert.equal(extractPriceFromText('Deal ₫89.000'), 89000)
})

test('TC-03: Product library groups multiple projects under one stable TikTok product identity', () => {
  const idA = productIdentity(FUJIHOME_TIKTOK_URL, 'home', 'Nồi Chiên Fujihome')
  const idB = productIdentity('https://shop.tiktok.com/view/product/1730643043426011694?utm_source=copy', 'home', 'Tên khác')
  assert.equal(idA, 'tiktok-product:1730643043426011694')
  assert.equal(idA, idB)

  const projects: VideoProjectRecord[] = [
    {
      id: 'proj-1',
      productId: 'cat-uuid-1',
      productName: 'Nồi Chiên Không Dầu Fujihome A10DG',
      category: 'home',
      priceVnd: 1490000,
      productUrl: FUJIHOME_TIKTOK_URL,
      thumbnailUrl: 'https://cdn.example.com/a.jpg',
      status: 'analyzed',
      voiceProvider: 'vibi-capcut',
      visualMode: 'vids-experiment',
      durationSec: 18.2,
      sceneCount: 5,
      hashtags: ['#fujihome'],
      storyboardScenes: [],
      estimatedCostVnd: 0,
      createdAt: '2026-12-08T01:00:00.000Z',
      updatedAt: '2026-12-08T01:00:00.000Z',
    },
    {
      id: 'proj-2',
      productId: 'cat-uuid-1',
      productName: 'Nồi Chiên Không Dầu Fujihome A10DG',
      category: 'home',
      priceVnd: 1490000,
      productUrl: 'https://shop.tiktok.com/view/product/1730643043426011694',
      thumbnailUrl: 'https://cdn.example.com/a.jpg',
      status: 'rendered',
      voiceProvider: 'vibi-capcut',
      visualMode: 'vids-experiment',
      durationSec: 18.5,
      sceneCount: 5,
      hashtags: ['#fujihome'],
      storyboardScenes: [],
      videoUrl: 'https://supabase.example.co/storage/v1/object/public/vipee-videos/proj-2.mp4',
      estimatedCostVnd: 0,
      createdAt: '2026-12-08T02:00:00.000Z',
      updatedAt: '2026-12-08T02:00:00.000Z',
    },
  ]

  const library = buildProductLibrary(projects)
  assert.equal(library.length, 1)
  assert.equal(library[0].catalogId, 'cat-uuid-1')
  assert.equal(library[0].projectCount, 2)
  assert.equal(library[0].renderedCount, 1)
  assert.equal(library[0].publishedCount, 0)
  assert.equal(library[0].latestStatus, 'rendered')
  assert.match(library[0].latestVideoUrl || '', /proj-2\.mp4$/)
})

test('TC-04: Dashboard snapshot computes accurate KPIs, service breakdown, and 0 VND free-tier costs', () => {
  for (const service of Object.keys(SERVICE_META) as Array<keyof typeof SERVICE_META>) {
    assert.equal(estimateServiceCostVnd(service, 'success'), 0)
    assert.equal(estimateServiceCostVnd(service, 'error'), 0)
  }

  const projects: VideoProjectRecord[] = [
    {
      id: 'p1',
      productName: 'Fujihome A10DG',
      category: 'home',
      status: 'rendered',
      voiceProvider: 'vibi-capcut',
      visualMode: 'vids-experiment',
      durationSec: 18.3,
      sceneCount: 5,
      hashtags: [],
      storyboardScenes: [],
      estimatedCostVnd: 0,
      createdAt: '2026-12-08T01:00:00.000Z',
      updatedAt: '2026-12-08T01:05:00.000Z',
    },
    {
      id: 'p2',
      productName: 'Kệ rửa chén',
      category: 'home',
      status: 'published',
      voiceProvider: 'vibi-capcut',
      visualMode: 'vids-experiment',
      durationSec: 20.6,
      sceneCount: 6,
      hashtags: [],
      storyboardScenes: [],
      estimatedCostVnd: 0,
      createdAt: '2026-12-08T02:00:00.000Z',
      updatedAt: '2026-12-08T02:05:00.000Z',
    },
  ]

  const logs: ApiUsageLogRecord[] = [
    {id: 'l1', projectId: 'p1', service: 'tiktok-import', status: 'success', durationMs: 8000, estimatedCostVnd: 0, createdAt: '2026-12-08T01:00:00.000Z'},
    {id: 'l2', projectId: 'p1', service: 'gemini-analyze', status: 'success', durationMs: 18000, estimatedCostVnd: 0, createdAt: '2026-12-08T01:01:00.000Z'},
    {id: 'l3', projectId: 'p1', service: 'vibi-capcut', status: 'success', durationMs: 14000, estimatedCostVnd: 0, createdAt: '2026-12-08T01:02:00.000Z'},
    {id: 'l4', projectId: 'p1', service: 'google-vids', status: 'error', durationMs: 2000, estimatedCostVnd: 0, errorMessage: 'Bridge limit', createdAt: '2026-12-08T01:03:00.000Z'},
  ]

  const snapshot = buildDashboardSnapshot('supabase', projects, logs)
  assert.equal(snapshot.storageMode, 'supabase')
  assert.equal(snapshot.summary.totalProjects, 2)
  assert.equal(snapshot.summary.renderedProjects, 2)
  assert.equal(snapshot.summary.publishedProjects, 1)
  assert.equal(snapshot.summary.totalApiCalls, 4)
  assert.equal(snapshot.summary.successRatePercent, 75)
  assert.equal(snapshot.summary.avgPipelineMs, 10500)
  assert.equal(snapshot.summary.totalEstimatedCostVnd, 0)
  assert.equal(snapshot.serviceBreakdown.length, 4)
})

test('TC-05: 15-second AI video prompt expansion builds lively 4-beat sequence and stays idempotent', () => {
  const basePrompt =
    'An 8-second product demo. 0–0.8s: establish product. 0.8–6.2s: hand pulls out air fryer basket. 6.2–8s: hand withdraws.'
  const unchanged = expandPromptForLongDuration(basePrompt, 8)
  assert.equal(unchanged, basePrompt)

  const expanded = expandPromptForLongDuration(basePrompt, 15)
  assert.match(expanded, /15-second/)
  assert.match(expanded, /3\.8s/)
  assert.match(expanded, /12\.6s/)
  assert.equal(expandPromptForLongDuration(expanded, 15), expanded)
})

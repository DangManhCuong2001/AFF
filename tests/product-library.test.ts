import assert from 'node:assert/strict'
import test from 'node:test'
import {buildProductLibrary} from '@/lib/ops/products'
import type {VideoProjectRecord} from '@/lib/ops/types'

const project = (overrides: Partial<VideoProjectRecord>): VideoProjectRecord => ({
  id: 'project-1',
  productName: 'Quạt Fujihome',
  category: 'home',
  priceVnd: 1200000,
  productUrl: 'https://shop.example/fujihome-fan',
  thumbnailUrl: 'https://img.example/fan.jpg',
  status: 'analyzed',
  voiceProvider: 'google',
  visualMode: 'images',
  durationSec: 20,
  sceneCount: 4,
  caption: null,
  hashtags: [],
  storyboardScenes: [],
  tiktokPublishId: null,
  tiktokMode: null,
  videoUrl: null,
  estimatedCostVnd: 0,
  createdAt: '2026-12-04T09:00:00.000Z',
  updatedAt: '2026-12-04T09:00:00.000Z',
  ...overrides,
})

test('product library groups real runs by product URL and keeps the latest run', () => {
  const result = buildProductLibrary([
    project({id: 'older', updatedAt: '2026-12-04T09:00:00.000Z'}),
    project({
      id: 'newer',
      status: 'published',
      videoUrl: 'https://cdn.example/fan.mp4',
      updatedAt: '2026-12-04T10:00:00.000Z',
    }),
  ])

  assert.equal(result.length, 1)
  assert.equal(result[0].projectCount, 2)
  assert.equal(result[0].latestProjectId, 'newer')
  assert.equal(result[0].latestStatus, 'published')
  assert.equal(result[0].renderedCount, 1)
  assert.equal(result[0].publishedCount, 1)
  assert.equal(result[0].latestVideoUrl, 'https://cdn.example/fan.mp4')
})

test('products without a URL remain separate when their category and name differ', () => {
  const result = buildProductLibrary([
    project({id: 'fan', productUrl: null, productName: 'Quạt Fujihome'}),
    project({id: 'dryer', productUrl: null, productName: 'Máy sấy FujiE'}),
  ])

  assert.equal(result.length, 2)
})

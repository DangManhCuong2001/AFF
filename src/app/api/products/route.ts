import {NextResponse} from 'next/server'
import {
  deleteCatalogProduct,
  getCatalogProducts,
  getProjectsSnapshot,
  updateCatalogProduct,
  upsertCatalogProduct,
} from '@/lib/ops/store'
import {buildProductLibrary, productIdentity} from '@/lib/ops/products'
import {NextRequest} from 'next/server'

export const dynamic = 'force-dynamic'

/** Returns a library derived from real video production records. */
export async function GET() {
  try {
    const [snapshot, catalog] = await Promise.all([getProjectsSnapshot(), getCatalogProducts()])
    const catalogById = new Map(catalog.map((item) => [item.id, item]))
    const products = buildProductLibrary(snapshot.projects.map((project) => {
      const item = project.productId ? catalogById.get(project.productId) : null
      return item ? {...project, productName: item.productName, category: item.category, productUrl: item.productUrl,
        priceVnd: item.priceVnd, thumbnailUrl: item.thumbnailUrl || project.thumbnailUrl} : project
    }))
    const byKey = new Map(products.map((product) => [product.key, product]))
    for (const item of catalog) {
      const key = productIdentity(item.productUrl, item.category, item.productName)
      const existing = byKey.get(key)
      if (existing) {
        existing.catalogId = item.id
        continue
      }
      if (!byKey.has(key)) {
        products.push({
          key,
          catalogId: item.id,
          productName: item.productName,
          category: item.category,
          priceVnd: item.priceVnd,
          productUrl: item.productUrl,
          thumbnailUrl: item.thumbnailUrl,
          latestStatus: 'analyzed',
          projectCount: 0,
          renderedCount: 0,
          publishedCount: 0,
          latestProjectId: '',
          latestProjectUpdatedAt: item.updatedAt,
          latestVideoUrl: null,
        })
      }
    }
    return NextResponse.json({storageMode: snapshot.storageMode, products})
  } catch (error) {
    return NextResponse.json(
      {error: error instanceof Error ? error.message : 'Không thể tải thư viện sản phẩm.'},
      {status: 500},
    )
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      productName?: string
      category?: string
      priceVnd?: number | null
      productUrl?: string | null
      shopProductId?: string | null
      thumbnailUrl?: string | null
    }
    if (!body.productName?.trim()) return NextResponse.json({error: 'Thiếu tên sản phẩm.'}, {status: 400})
    if (body.priceVnd != null && (!Number.isFinite(body.priceVnd) || body.priceVnd < 0)) return NextResponse.json({error: 'Giá sản phẩm không hợp lệ.'}, {status: 400})
    if (body.thumbnailUrl) {
      try { if (!['http:', 'https:'].includes(new URL(body.thumbnailUrl).protocol)) throw new Error() }
      catch { return NextResponse.json({error: 'URL ảnh không hợp lệ.'}, {status: 400}) }
    }
    if (!body.productUrl) {
      const catalog = await getCatalogProducts()
      if (catalog.some((item) => !item.productUrl && item.category === (body.category || 'home') && item.productName.trim().toLowerCase() === body.productName?.trim().toLowerCase())) {
        return NextResponse.json({error: 'Sản phẩm này đã có trong thư viện.'}, {status: 409})
      }
    }
    return NextResponse.json({product: await upsertCatalogProduct({...body, productName: body.productName.trim()})})
  } catch (error) {
    return NextResponse.json({error: error instanceof Error ? error.message : 'Không thể lưu sản phẩm.'}, {status: 500})
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      id?: string
      productName?: string
      category?: string
      priceVnd?: number | null
      productUrl?: string | null
      thumbnailUrl?: string | null
    }
    if (!body.id || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(body.id)) return NextResponse.json({error: 'Mã sản phẩm không hợp lệ.'}, {status: 400})
    if (!body.productName?.trim()) return NextResponse.json({error: 'Thiếu tên sản phẩm.'}, {status: 400})
    if (body.priceVnd != null && (!Number.isFinite(body.priceVnd) || body.priceVnd < 0)) return NextResponse.json({error: 'Giá sản phẩm không hợp lệ.'}, {status: 400})
    if (body.productUrl) {
      try {
        const url = new URL(body.productUrl)
        if (url.protocol !== 'https:' || !['tiktok.com', 'shop.tiktok.com', 'www.tiktok.com', 'vt.tiktok.com', 'vm.tiktok.com'].includes(url.hostname)) throw new Error()
      } catch { return NextResponse.json({error: 'Link TikTok Shop không hợp lệ.'}, {status: 400}) }
    }
    const current = (await getCatalogProducts()).find((item) => item.id === body.id)
    if (!current) return NextResponse.json({error: 'Không tìm thấy sản phẩm.'}, {status: 404})
    const currentTikTokId = current.shopProductId?.match(/^\d{10,}$/)?.[0] || current.productUrl?.match(/(?:product|pdp)\/(\d{10,})/i)?.[1]
    const nextTikTokId = body.productUrl?.match(/(?:product|pdp)\/(\d{10,})/i)?.[1]
    if (currentTikTokId && nextTikTokId && currentTikTokId !== nextTikTokId) {
      return NextResponse.json({error: 'Link TikTok thuộc sản phẩm khác.'}, {status: 400})
    }
    if (body.thumbnailUrl) {
      try { if (!['http:', 'https:'].includes(new URL(body.thumbnailUrl).protocol)) throw new Error() }
      catch { return NextResponse.json({error: 'URL ảnh không hợp lệ.'}, {status: 400}) }
    }
    return NextResponse.json({product: await updateCatalogProduct(body.id, {
      productName: body.productName.trim(),
      category: body.category?.trim() || 'home',
      priceVnd: body.priceVnd ?? null,
      productUrl: body.productUrl?.trim() || null,
      thumbnailUrl: body.thumbnailUrl?.trim() || null,
    })})
  } catch (error) {
    return NextResponse.json({error: error instanceof Error ? error.message : 'Không thể cập nhật sản phẩm.'}, {status: 500})
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const id = req.nextUrl.searchParams.get('id')?.trim()
    if (!id || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
      return NextResponse.json({error: 'Mã sản phẩm không hợp lệ.'}, {status: 400})
    }
    await deleteCatalogProduct(id)
    return NextResponse.json({ok: true})
  } catch (error) {
    return NextResponse.json(
      {error: error instanceof Error ? error.message : 'Không thể xóa sản phẩm.'},
      {status: 500},
    )
  }
}

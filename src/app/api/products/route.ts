import {NextResponse} from 'next/server'
import {getCatalogProducts, getDashboardSnapshot, upsertCatalogProduct} from '@/lib/ops/store'
import {buildProductLibrary, productIdentity} from '@/lib/ops/products'
import {NextRequest} from 'next/server'

export const dynamic = 'force-dynamic'

/** Returns a library derived from real video production records. */
export async function GET() {
  try {
    const snapshot = await getDashboardSnapshot()
    const products = buildProductLibrary(snapshot.projects)
    const catalog = await getCatalogProducts()
    const byKey = new Map(products.map((product) => [product.key, product]))
    for (const item of catalog) {
      const key = productIdentity(item.productUrl, item.category, item.productName)
      if (!byKey.has(key)) {
        products.push({
          key,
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
    return NextResponse.json({product: await upsertCatalogProduct({...body, productName: body.productName.trim()})})
  } catch (error) {
    return NextResponse.json({error: error instanceof Error ? error.message : 'Không thể lưu sản phẩm.'}, {status: 500})
  }
}

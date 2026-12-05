import {NextRequest, NextResponse} from 'next/server'
import {getCatalogProducts, getDashboardSnapshot} from '@/lib/ops/store'
import {buildProductLibrary, productKey} from '@/lib/ops/products'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const key = request.nextUrl.searchParams.get('key')?.trim().toLowerCase()
  if (!key) return NextResponse.json({error: 'Thiếu mã sản phẩm.'}, {status: 400})

  try {
    const snapshot = await getDashboardSnapshot()
    const projects = snapshot.projects.filter((project) => productKey(project) === key)
    const libraryProduct = buildProductLibrary(projects)[0]
    const catalog = (await getCatalogProducts()).find((item) =>
      (item.productUrl || `${item.category}:${item.productName}`).trim().toLowerCase() === key,
    )

    if (!libraryProduct && !catalog) {
      return NextResponse.json({error: 'Không tìm thấy sản phẩm.'}, {status: 404})
    }

    return NextResponse.json({
      storageMode: snapshot.storageMode,
      product: libraryProduct || {
        key,
        productName: catalog?.productName,
        category: catalog?.category,
        priceVnd: catalog?.priceVnd,
        productUrl: catalog?.productUrl,
        thumbnailUrl: catalog?.thumbnailUrl,
        latestStatus: 'analyzed',
        projectCount: 0,
        renderedCount: 0,
        publishedCount: 0,
        latestProjectId: '',
        latestProjectUpdatedAt: catalog?.updatedAt,
        latestVideoUrl: null,
      },
      projects,
    })
  } catch (error) {
    return NextResponse.json({error: error instanceof Error ? error.message : 'Không thể tải sản phẩm.'}, {status: 500})
  }
}

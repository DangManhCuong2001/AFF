import {NextRequest, NextResponse} from 'next/server'
import {getCatalogProductById, getCatalogProducts, getProjectsSnapshot} from '@/lib/ops/store'
import {buildProductLibrary, productIdentity, productKey} from '@/lib/ops/products'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const id = request.nextUrl.searchParams.get('id')?.trim()
  const key = request.nextUrl.searchParams.get('key')?.trim().toLowerCase()
  if (!id && !key) return NextResponse.json({error: 'Thiếu mã sản phẩm.'}, {status: 400})
  const normalizedKey = key ? (key.startsWith('tiktok-product:') ? key : productIdentity(key)) : null

  try {
    const [snapshot, catalog] = await Promise.all([
      getProjectsSnapshot(),
      id
        ? getCatalogProductById(id)
        : getCatalogProducts().then((items) =>
            items.find(
              (item) =>
                productIdentity(item.productUrl, item.category, item.productName) === normalizedKey,
            ) || null,
          ),
    ])
    const catalogKey = catalog ? productIdentity(catalog.productUrl, catalog.category, catalog.productName) : null
    const projects = snapshot.projects.filter((project) => (catalog && project.productId === catalog.id) || (catalogKey && productKey(project) === catalogKey) || (!id && productKey(project) === normalizedKey))
    const libraryProduct = buildProductLibrary(catalog ? projects.map((project) => ({
      ...project,
      productName: catalog.productName,
      category: catalog.category,
      productUrl: catalog.productUrl,
      priceVnd: catalog.priceVnd,
      thumbnailUrl: catalog.thumbnailUrl || project.thumbnailUrl,
    })) : projects)[0]

    if (!libraryProduct && !catalog) {
      return NextResponse.json({error: 'Không tìm thấy sản phẩm.'}, {status: 404})
    }

    return NextResponse.json({
      storageMode: snapshot.storageMode,
      product: libraryProduct ? {...libraryProduct,
        key: catalog ? productIdentity(catalog.productUrl, catalog.category, catalog.productName) : libraryProduct.key,
        catalogId: catalog?.id || libraryProduct.catalogId,
        productName: catalog?.productName || libraryProduct.productName,
        category: catalog?.category || libraryProduct.category,
        priceVnd: catalog ? catalog.priceVnd : libraryProduct.priceVnd,
        productUrl: catalog ? catalog.productUrl : libraryProduct.productUrl,
        thumbnailUrl: catalog?.thumbnailUrl || libraryProduct.thumbnailUrl,
      } : {
        key: normalizedKey || productIdentity(catalog?.productUrl, catalog?.category, catalog?.productName),
        catalogId: catalog?.id,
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

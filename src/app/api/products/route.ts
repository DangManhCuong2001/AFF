import {NextResponse} from 'next/server'
import {getDashboardSnapshot} from '@/lib/ops/store'
import {buildProductLibrary} from '@/lib/ops/products'

export const dynamic = 'force-dynamic'

/** Returns a library derived from real video production records. */
export async function GET() {
  try {
    const snapshot = await getDashboardSnapshot()
    return NextResponse.json({storageMode: snapshot.storageMode, products: buildProductLibrary(snapshot.projects)})
  } catch (error) {
    return NextResponse.json(
      {error: error instanceof Error ? error.message : 'Không thể tải thư viện sản phẩm.'},
      {status: 500},
    )
  }
}

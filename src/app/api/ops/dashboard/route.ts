import {NextResponse} from 'next/server'
import {getDashboardSnapshot} from '@/lib/ops/store'

export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const snapshot = await getDashboardSnapshot()
    return NextResponse.json(snapshot)
  } catch (error) {
    return NextResponse.json(
      {error: error instanceof Error ? error.message : 'Không thể tải dữ liệu Dashboard.'},
      {status: 500},
    )
  }
}


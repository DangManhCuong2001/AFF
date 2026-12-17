import {NextResponse} from 'next/server'
import {pingSupabaseKeepalive} from '@/lib/ops/store'

export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const result = await pingSupabaseKeepalive()
    return NextResponse.json(result, {
      status: 200,
      headers: {'Cache-Control': 'no-store'},
    })
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : 'Supabase keepalive failed',
        checkedAt: new Date().toISOString(),
      },
      {
        status: 503,
        headers: {'Cache-Control': 'no-store'},
      },
    )
  }
}

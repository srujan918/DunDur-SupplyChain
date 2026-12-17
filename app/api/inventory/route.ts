import { NextResponse } from 'next/server'
import { buildInventoryDashboard } from '@/lib/inventoryEngine'
import { readStore } from '@/lib/serverStore'

export const dynamic = 'force-dynamic'

export async function GET(): Promise<NextResponse> {
  try {
    const state = await readStore()
    const dashboard = buildInventoryDashboard(state)
    return NextResponse.json({ dashboard }, { status: 200 })
  } catch (err) {
    console.error('GET /api/inventory failed:', err)
    return NextResponse.json(
      { errors: ['Failed to compute inventory forecast.'] },
      { status: 500 },
    )
  }
}

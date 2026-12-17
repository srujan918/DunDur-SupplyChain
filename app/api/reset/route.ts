import { NextResponse } from 'next/server'
import { resetStore } from '@/lib/serverStore'

export const dynamic = 'force-dynamic'

export async function POST(): Promise<NextResponse> {
  try {
    const state = await resetStore()
    return NextResponse.json({ state }, { status: 200 })
  } catch (err) {
    console.error('POST /api/reset failed:', err)
    return NextResponse.json(
      { errors: ['Failed to reset shipment store.'] },
      { status: 500 },
    )
  }
}

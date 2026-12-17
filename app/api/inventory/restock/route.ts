import { NextRequest, NextResponse } from 'next/server'
import {
  approveRestockDispatch,
  buildInventoryDashboard,
  dismissRestockRecommendation,
} from '@/lib/inventoryEngine'
import { readStore, writeStore } from '@/lib/serverStore'

export const dynamic = 'force-dynamic'

type RestockAction = 'APPROVE' | 'DISMISS'

interface RestockBody {
  action?: RestockAction
  inventoryItemId?: string
  reams?: number | string
  orderNumber?: string
  payload?: {
    inventoryItemId?: string
    reams?: number | string
    orderNumber?: string
  }
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  let body: RestockBody
  try {
    const parsed: unknown = await req.json()
    if (!parsed || typeof parsed !== 'object') {
      return NextResponse.json(
        { errors: ['Request body must be a JSON object.'] },
        { status: 400 },
      )
    }
    body = parsed as RestockBody
  } catch {
    return NextResponse.json(
      { errors: ['Invalid JSON request body.'] },
      { status: 400 },
    )
  }

  const inventoryItemId = String(
    body.payload?.inventoryItemId ?? body.inventoryItemId ?? '',
  ).trim()
  const orderNumber = body.payload?.orderNumber ?? body.orderNumber

  try {
    const state = await readStore()

    switch (body.action) {
      case 'APPROVE': {
        const rawReams = body.payload?.reams ?? body.reams
        const result = approveRestockDispatch(state, {
          inventoryItemId,
          reams: Number(rawReams),
          orderNumber,
        })
        if (!result.ok) {
          return NextResponse.json({ errors: result.errors }, { status: 400 })
        }
        await writeStore(result.state)
        return NextResponse.json(
          {
            state: result.state,
            dashboard: buildInventoryDashboard(result.state),
            order: result.order,
            shipment: result.shipment,
          },
          { status: 200 },
        )
      }

      case 'DISMISS': {
        const result = dismissRestockRecommendation(state, {
          inventoryItemId,
          orderNumber,
        })
        if (!result.ok) {
          return NextResponse.json({ errors: result.errors }, { status: 400 })
        }
        await writeStore(result.state)
        return NextResponse.json(
          {
            state: result.state,
            dashboard: buildInventoryDashboard(result.state),
            order: result.order,
          },
          { status: 200 },
        )
      }

      default:
        return NextResponse.json(
          { errors: ['Unsupported restock action. Expected APPROVE or DISMISS.'] },
          { status: 400 },
        )
    }
  } catch (err) {
    console.error('POST /api/inventory/restock failed:', err)
    return NextResponse.json(
      { errors: ['Failed to process restock action.'] },
      { status: 500 },
    )
  }
}

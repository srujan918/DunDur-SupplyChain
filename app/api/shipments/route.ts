import { NextRequest, NextResponse } from 'next/server'
import { readStore, writeStore } from '@/lib/serverStore'
import {
  advanceSimulationTick,
  createShipment,
  toggleSimulation,
  updateShipmentStatus,
} from '@/lib/shipmentEngine'
import type { DispatchInput, ShipmentStatus } from '@/lib/shipments/types'

export const dynamic = 'force-dynamic'

type ShipmentAction =
  | 'CREATE'
  | 'UPDATE_STATUS'
  | 'TOGGLE_SIMULATION'
  | 'TICK'

interface PostBody {
  action?: ShipmentAction
  payload?: Record<string, unknown>
  active?: boolean
  [key: string]: unknown
}

export async function GET(): Promise<NextResponse> {
  try {
    const state = await readStore()
    return NextResponse.json({ state }, { status: 200 })
  } catch (err) {
    console.error('GET /api/shipments failed:', err)
    return NextResponse.json(
      { errors: ['Failed to read shipment store.'] },
      { status: 500 },
    )
  }
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  let body: PostBody
  try {
    const parsed: unknown = await req.json()
    if (!parsed || typeof parsed !== 'object') {
      return NextResponse.json(
        { errors: ['Request body must be a JSON object.'] },
        { status: 400 },
      )
    }
    body = parsed as PostBody
  } catch {
    return NextResponse.json(
      { errors: ['Invalid JSON request body.'] },
      { status: 400 },
    )
  }

  const action = body.action
  const data: Record<string, unknown> =
    body.payload && typeof body.payload === 'object' ? body.payload : body

  try {
    const state = await readStore()

    switch (action) {
      case 'CREATE': {
        const rawReams = data.reams
        const rawDistance = data.distanceKm
        const input: DispatchInput = {
          paperSku: String(data.paperSku ?? ''),
          reams:
            rawReams === '' || rawReams === undefined || rawReams === null
              ? ''
              : Number(rawReams),
          originWarehouseId: String(data.originWarehouseId ?? ''),
          destinationBranchId: String(data.destinationBranchId ?? ''),
          supplierId: String(data.supplierId ?? ''),
          carrier: String(data.carrier ?? ''),
          priority: data.priority as DispatchInput['priority'],
          distanceKm:
            rawDistance === '' || rawDistance === undefined || rawDistance === null
              ? ''
              : Number(rawDistance),
        }

        const result = createShipment(state, input)
        if (!result.ok) {
          return NextResponse.json({ errors: result.errors }, { status: 400 })
        }

        await writeStore(result.state)
        return NextResponse.json({ state: result.state }, { status: 200 })
      }

      case 'UPDATE_STATUS': {
        const shipmentId = String(data.shipmentId ?? data.id ?? '')
        const status = data.status as ShipmentStatus
        const result = updateShipmentStatus(state, {
          shipmentId,
          status,
          checkpoint:
            typeof data.checkpoint === 'string' ? data.checkpoint : undefined,
          message: typeof data.message === 'string' ? data.message : undefined,
        })

        if (!result.ok) {
          return NextResponse.json({ errors: result.errors }, { status: 400 })
        }

        await writeStore(result.state)
        return NextResponse.json({ state: result.state }, { status: 200 })
      }

      case 'TOGGLE_SIMULATION': {
        const activeOverride =
          typeof data.active === 'boolean'
            ? data.active
            : typeof body.active === 'boolean'
              ? body.active
              : undefined
        const nextState = toggleSimulation(state, activeOverride)
        await writeStore(nextState)
        return NextResponse.json({ state: nextState }, { status: 200 })
      }

      case 'TICK': {
        const nextState = advanceSimulationTick(state)
        await writeStore(nextState)
        return NextResponse.json({ state: nextState }, { status: 200 })
      }

      default:
        return NextResponse.json(
          {
            errors: [
              'Unsupported action. Expected CREATE, UPDATE_STATUS, TOGGLE_SIMULATION, or TICK.',
            ],
          },
          { status: 400 },
        )
    }
  } catch (err) {
    console.error('POST /api/shipments failed:', err)
    return NextResponse.json(
      { errors: ['Failed to process shipment action.'] },
      { status: 500 },
    )
  }
}

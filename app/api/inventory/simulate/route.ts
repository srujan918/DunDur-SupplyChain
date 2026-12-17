import { NextRequest, NextResponse } from 'next/server'
import {
  advanceSimulatedDay,
  buildInventoryDashboard,
  resetForecastSimulation,
  setDemandSurge,
} from '@/lib/inventoryEngine'
import { readStore, writeStore } from '@/lib/serverStore'

export const dynamic = 'force-dynamic'

type SimulateAction = 'SET_SURGE' | 'ADVANCE_DAY' | 'RESET_SIM'

interface SimulateBody {
  action?: SimulateAction
  surgePercent?: number
  payload?: {
    surgePercent?: number
  }
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  let body: SimulateBody
  try {
    const parsed: unknown = await req.json()
    if (!parsed || typeof parsed !== 'object') {
      return NextResponse.json(
        { errors: ['Request body must be a JSON object.'] },
        { status: 400 },
      )
    }
    body = parsed as SimulateBody
  } catch {
    return NextResponse.json(
      { errors: ['Invalid JSON request body.'] },
      { status: 400 },
    )
  }

  try {
    const state = await readStore()

    switch (body.action) {
      case 'SET_SURGE': {
        const rawSurge = body.payload?.surgePercent ?? body.surgePercent
        const res = setDemandSurge(state, Number(rawSurge))
        if (!res.ok) {
          return NextResponse.json({ errors: res.errors }, { status: 400 })
        }
        await writeStore(res.state)
        return NextResponse.json(
          {
            state: res.state,
            dashboard: buildInventoryDashboard(res.state),
          },
          { status: 200 },
        )
      }

      case 'ADVANCE_DAY': {
        const nextState = advanceSimulatedDay(state)
        await writeStore(nextState)
        return NextResponse.json(
          {
            state: nextState,
            dashboard: buildInventoryDashboard(nextState),
          },
          { status: 200 },
        )
      }

      case 'RESET_SIM': {
        const nextState = resetForecastSimulation(state)
        await writeStore(nextState)
        return NextResponse.json(
          {
            state: nextState,
            dashboard: buildInventoryDashboard(nextState),
          },
          { status: 200 },
        )
      }

      default:
        return NextResponse.json(
          {
            errors: [
              'Unsupported simulation action. Expected SET_SURGE, ADVANCE_DAY, or RESET_SIM.',
            ],
          },
          { status: 400 },
        )
    }
  } catch (err) {
    console.error('POST /api/inventory/simulate failed:', err)
    return NextResponse.json(
      { errors: ['Failed to run forecast simulation.'] },
      { status: 500 },
    )
  }
}

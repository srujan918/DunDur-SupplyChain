'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type {
  DispatchInput,
  MutationResult,
  Shipment,
  ShipmentStatus,
  StoreState,
} from './types'

const TICK_MS = 3000

export interface ShipmentKpis {
  active: number
  inTransit: number
  alerts: number
  delayed: number
  missing: number
  onTimeRate: number
  totalCo2Kg: number
  visibilityPct: number
  recycledPct: number
}

function computeKpis(shipments: Shipment[], now: number): ShipmentKpis {
  const active = shipments.filter((s) => s.status !== 'DELIVERED')
  const delayed = shipments.filter((s) => s.status === 'DELAYED').length
  const missing = shipments.filter((s) => s.status === 'MISSING').length
  const totalReams = shipments.reduce((n, s) => n + s.reams, 0)
  const recycledReams = shipments.reduce((n, s) => n + (s.reams * s.recycledPct) / 100, 0)
  const freshlyReporting = active.filter(
    (s) => s.status !== 'MISSING' && now - Date.parse(s.updatedAt) < 60 * 60_000,
  )
  return {
    active: active.length,
    inTransit: shipments.filter((s) => s.status === 'IN_TRANSIT').length,
    alerts: delayed + missing,
    delayed,
    missing,
    onTimeRate: shipments.length
      ? ((shipments.length - delayed - missing) / shipments.length) * 100
      : 100,
    totalCo2Kg: shipments.reduce((n, s) => n + s.co2Kg, 0),
    visibilityPct: active.length ? (freshlyReporting.length / active.length) * 100 : 100,
    recycledPct: totalReams ? (recycledReams / totalReams) * 100 : 0,
  }
}

function parseSyncMs(state: StoreState): number {
  const parsed = Date.parse(state.lastTickAt)
  return Number.isFinite(parsed) ? parsed : Date.now()
}

/**
 * Backend-wired shipment command hook backed by /api/shipments and /api/reset.
 */
export function useShipmentCommand() {
  const [state, setState] = useState<StoreState | null>(null)
  const [live, setLive] = useState(true)
  const [lastTick, setLastTick] = useState<number | null>(null)
  const tickInFlightRef = useRef(false)
  const mutationInFlightRef = useRef(0)
  const stateSeqRef = useRef(0)

  const applyServerState = useCallback((next: StoreState) => {
    setState(next)
    setLive(next.simulationActive)
    setLastTick(parseSyncMs(next))
  }, [])

  useEffect(() => {
    let cancelled = false
    const reqSeq = ++stateSeqRef.current

    const loadInitial = async () => {
      try {
        const res = await fetch('/api/shipments', { cache: 'no-store' })
        if (!res.ok) return
        const data = (await res.json()) as { state?: StoreState }
        if (
          !cancelled &&
          data.state &&
          reqSeq === stateSeqRef.current &&
          mutationInFlightRef.current === 0
        ) {
          applyServerState(data.state)
        }
      } catch (err) {
        console.error('Initial shipment fetch failed:', err)
      }
    }

    void loadInitial()
    return () => {
      cancelled = true
    }
  }, [applyServerState])

  const loaded = state !== null

  useEffect(() => {
    if (!live || !loaded) return
    let cancelled = false

    const timer = setInterval(async () => {
      if (tickInFlightRef.current || mutationInFlightRef.current > 0) return
      tickInFlightRef.current = true
      const startSeq = stateSeqRef.current
      try {
        const res = await fetch('/api/shipments', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'TICK' }),
        })
        if (!res.ok) return
        const data = (await res.json()) as { state?: StoreState }
        if (
          !cancelled &&
          data.state &&
          mutationInFlightRef.current === 0 &&
          startSeq === stateSeqRef.current
        ) {
          stateSeqRef.current += 1
          applyServerState(data.state)
        }
      } catch (err) {
        console.error('Simulation tick failed:', err)
      } finally {
        tickInFlightRef.current = false
      }
    }, TICK_MS)

    return () => {
      cancelled = true
      clearInterval(timer)
    }
  }, [live, loaded, applyServerState])

  const toggleLive = useCallback(async () => {
    const nextActive = !live
    setLive(nextActive)
    mutationInFlightRef.current += 1
    const reqSeq = ++stateSeqRef.current
    try {
      const res = await fetch('/api/shipments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'TOGGLE_SIMULATION',
          payload: { active: nextActive },
        }),
      })
      if (!res.ok) return
      const data = (await res.json()) as { state?: StoreState }
      if (data.state && reqSeq === stateSeqRef.current) {
        applyServerState(data.state)
      }
    } catch (err) {
      console.error('Toggle simulation failed:', err)
    } finally {
      mutationInFlightRef.current = Math.max(0, mutationInFlightRef.current - 1)
    }
  }, [live, applyServerState])

  const dispatchShipment = useCallback(
    async (input: DispatchInput): Promise<MutationResult> => {
      mutationInFlightRef.current += 1
      const reqSeq = ++stateSeqRef.current
      try {
        const res = await fetch('/api/shipments', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'CREATE', payload: input }),
        })
        const data = (await res.json()) as {
          state?: StoreState
          errors?: string[]
          error?: string
        }

        if (!res.ok) {
          const errors = Array.isArray(data.errors) && data.errors.length > 0
            ? data.errors
            : [data.error ?? 'Dispatch failed validation.']
          return { ok: false, errors }
        }

        if (data.state && reqSeq === stateSeqRef.current) {
          applyServerState(data.state)
        }
        return { ok: true }
      } catch {
        return { ok: false, errors: ['Network error while dispatching shipment.'] }
      } finally {
        mutationInFlightRef.current = Math.max(0, mutationInFlightRef.current - 1)
      }
    },
    [applyServerState],
  )

  const updateStatus = useCallback(
    async (id: string, status: ShipmentStatus): Promise<MutationResult> => {
      mutationInFlightRef.current += 1
      const reqSeq = ++stateSeqRef.current
      try {
        const res = await fetch('/api/shipments', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'UPDATE_STATUS',
            payload: { shipmentId: id, status },
          }),
        })
        const data = (await res.json()) as {
          state?: StoreState
          errors?: string[]
          error?: string
        }

        if (!res.ok) {
          const errors = Array.isArray(data.errors) && data.errors.length > 0
            ? data.errors
            : [data.error ?? 'Failed to update shipment status.']
          return { ok: false, errors }
        }

        if (data.state && reqSeq === stateSeqRef.current) {
          applyServerState(data.state)
        }
        return { ok: true }
      } catch {
        return { ok: false, errors: ['Network error while updating shipment status.'] }
      } finally {
        mutationInFlightRef.current = Math.max(0, mutationInFlightRef.current - 1)
      }
    },
    [applyServerState],
  )

  const flagMissing = useCallback(
    (id: string) => updateStatus(id, 'MISSING'),
    [updateStatus],
  )

  const resetDemo = useCallback(async () => {
    setState(null)
    mutationInFlightRef.current += 1
    const reqSeq = ++stateSeqRef.current
    try {
      const res = await fetch('/api/reset', { method: 'POST' })
      if (!res.ok) return
      const data = (await res.json()) as { state?: StoreState }
      if (data.state && reqSeq === stateSeqRef.current) {
        applyServerState(data.state)
      }
    } catch (err) {
      console.error('Demo reset failed:', err)
    } finally {
      mutationInFlightRef.current = Math.max(0, mutationInFlightRef.current - 1)
    }
  }, [applyServerState])

  const kpis = useMemo(
    () => (state ? computeKpis(state.shipments, lastTick ?? 0) : null),
    [state, lastTick],
  )

  const syncServerState = useCallback(
    (next: StoreState) => {
      stateSeqRef.current += 1
      applyServerState(next)
    },
    [applyServerState],
  )

  return {
    shipments: state?.shipments ?? [],
    events: state?.events ?? [],
    loading: !loaded,
    kpis,
    live,
    lastTick,
    toggleLive,
    dispatchShipment,
    updateStatus,
    flagMissing,
    resetDemo,
    syncServerState,
  }
}

export type ShipmentCommand = ReturnType<typeof useShipmentCommand>

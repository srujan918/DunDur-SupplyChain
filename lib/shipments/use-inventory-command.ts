'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import type { InventoryDashboardPayload } from '@/lib/inventoryEngine'
import type { RestockOrder, Shipment, StoreState } from '@/lib/shipments/types'

export interface LlmHealthStatus {
  online: boolean
  activeModel: string | null
  checked: boolean
}

export interface DispatchBriefResult {
  source: 'local-llm' | 'rule-fallback'
  model: string
  latencyMs: number
  generatedAt: string
  brief: {
    headline: string
    priorities: [string, string, string]
    sustainabilityNote: string
  }
}

export type RestockActionResponse =
  | { ok: true; order: RestockOrder; shipment?: Shipment }
  | { ok: false; errors: string[] }

export function useInventoryCommand(
  syncSignature: string,
  onStoreSynced: (next: StoreState) => void,
) {
  const [dashboard, setDashboard] = useState<InventoryDashboardPayload | null>(null)
  const [loading, setLoading] = useState(true)
  const [simulating, setSimulating] = useState(false)
  const [llmStatus, setLlmStatus] = useState<LlmHealthStatus>({
    online: false,
    activeModel: null,
    checked: false,
  })
  const [brief, setBrief] = useState<DispatchBriefResult | null>(null)
  const [briefLoading, setBriefLoading] = useState(false)

  const seqRef = useRef(0)
  const mutationInFlightRef = useRef(0)

  const fetchInventory = useCallback(async () => {
    if (mutationInFlightRef.current > 0) return
    const reqSeq = ++seqRef.current
    try {
      const res = await fetch('/api/inventory', { cache: 'no-store' })
      if (!res.ok) return
      const data = (await res.json()) as { dashboard?: InventoryDashboardPayload }
      if (data.dashboard && reqSeq === seqRef.current && mutationInFlightRef.current === 0) {
        setDashboard(data.dashboard)
        setLoading(false)
      }
    } catch (err) {
      console.error('Inventory forecast fetch failed:', err)
      setLoading(false)
    }
  }, [])

  const checkLlmHealth = useCallback(async () => {
    try {
      const res = await fetch('/api/inventory/brief', { cache: 'no-store' })
      if (!res.ok) {
        setLlmStatus({ online: false, activeModel: null, checked: true })
        return
      }
      const data = (await res.json()) as {
        online?: boolean
        activeModel?: string | null
      }
      setLlmStatus({
        online: Boolean(data.online),
        activeModel: data.activeModel ?? null,
        checked: true,
      })
    } catch {
      setLlmStatus({ online: false, activeModel: null, checked: true })
    }
  }, [])

  useEffect(() => {
    void fetchInventory()
  }, [fetchInventory, syncSignature])

  useEffect(() => {
    void checkLlmHealth()
  }, [checkLlmHealth])

  const runSimulation = useCallback(
    async (
      action: 'SET_SURGE' | 'ADVANCE_DAY' | 'RESET_SIM',
      surgePercent?: number,
    ): Promise<{ ok: true } | { ok: false; errors: string[] }> => {
      setSimulating(true)
      mutationInFlightRef.current += 1
      const reqSeq = ++seqRef.current
      try {
        const res = await fetch('/api/inventory/simulate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(
            action === 'SET_SURGE' ? { action, surgePercent } : { action },
          ),
        })
        const data = (await res.json()) as {
          state?: StoreState
          dashboard?: InventoryDashboardPayload
          errors?: string[]
        }
        if (!res.ok) {
          return {
            ok: false,
            errors: data.errors ?? ['Simulation request failed.'],
          }
        }
        if (data.dashboard && reqSeq === seqRef.current) {
          setDashboard(data.dashboard)
          setLoading(false)
        }
        if (data.state) {
          onStoreSynced(data.state)
        }
        return { ok: true }
      } catch {
        return { ok: false, errors: ['Network error running simulation.'] }
      } finally {
        mutationInFlightRef.current = Math.max(0, mutationInFlightRef.current - 1)
        setSimulating(false)
      }
    },
    [onStoreSynced],
  )

  const approveRestock = useCallback(
    async (input: {
      inventoryItemId: string
      reams: number
      orderNumber?: string
    }): Promise<RestockActionResponse> => {
      mutationInFlightRef.current += 1
      const reqSeq = ++seqRef.current
      try {
        const res = await fetch('/api/inventory/restock', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'APPROVE',
            ...input,
          }),
        })
        const data = (await res.json()) as {
          state?: StoreState
          dashboard?: InventoryDashboardPayload
          order?: RestockOrder
          shipment?: Shipment
          errors?: string[]
        }
        if (!res.ok || !data.order) {
          return {
            ok: false,
            errors: data.errors ?? ['Restock dispatch validation failed.'],
          }
        }
        if (data.dashboard && reqSeq === seqRef.current) {
          setDashboard(data.dashboard)
        }
        if (data.state) {
          onStoreSynced(data.state)
        }
        return { ok: true, order: data.order, shipment: data.shipment }
      } catch {
        return { ok: false, errors: ['Network error approving restock dispatch.'] }
      } finally {
        mutationInFlightRef.current = Math.max(0, mutationInFlightRef.current - 1)
      }
    },
    [onStoreSynced],
  )

  const dismissRestock = useCallback(
    async (input: {
      inventoryItemId: string
      orderNumber?: string
    }): Promise<RestockActionResponse> => {
      mutationInFlightRef.current += 1
      const reqSeq = ++seqRef.current
      try {
        const res = await fetch('/api/inventory/restock', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'DISMISS',
            ...input,
          }),
        })
        const data = (await res.json()) as {
          state?: StoreState
          dashboard?: InventoryDashboardPayload
          order?: RestockOrder
          errors?: string[]
        }
        if (!res.ok || !data.order) {
          return {
            ok: false,
            errors: data.errors ?? ['Unable to dismiss recommendation.'],
          }
        }
        if (data.dashboard && reqSeq === seqRef.current) {
          setDashboard(data.dashboard)
        }
        if (data.state) {
          onStoreSynced(data.state)
        }
        return { ok: true, order: data.order }
      } catch {
        return { ok: false, errors: ['Network error dismissing recommendation.'] }
      } finally {
        mutationInFlightRef.current = Math.max(0, mutationInFlightRef.current - 1)
      }
    },
    [onStoreSynced],
  )

  const generateBrief = useCallback(async (focusItemId?: string) => {
    setBriefLoading(true)
    try {
      const res = await fetch('/api/inventory/brief', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(focusItemId ? { focusItemId } : {}),
      })
      if (!res.ok) return
      const data = (await res.json()) as DispatchBriefResult
      setBrief(data)
      if (data.source === 'local-llm') {
        setLlmStatus({
          online: true,
          activeModel: data.model,
          checked: true,
        })
      }
    } catch (err) {
      console.error('Brief generation failed:', err)
    } finally {
      setBriefLoading(false)
    }
  }, [])

  return {
    dashboard,
    loading,
    simulating,
    llmStatus,
    brief,
    briefLoading,
    refreshInventory: fetchInventory,
    refreshLlmHealth: checkLlmHealth,
    runSimulation,
    approveRestock,
    dismissRestock,
    generateBrief,
  }
}

export type InventoryCommand = ReturnType<typeof useInventoryCommand>

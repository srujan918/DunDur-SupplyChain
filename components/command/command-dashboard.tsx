'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  type OperatorSession,
  clearSession,
  getRolePermissions,
  saveSession,
} from '@/lib/auth/session'
import { humanizeEventMessage, matchesSupplyQuery } from '@/lib/labels'
import { SHIPMENT_STATUSES, type Shipment, type StatusFilter } from '@/lib/shipments/types'
import { useInventoryCommand } from '@/lib/shipments/use-inventory-command'
import { useShipmentCommand } from '@/lib/shipments/use-shipment-command'
import { DispatchDrawer } from './dispatch-drawer'
import { EventLedger } from './event-ledger'
import { FilterBar, type WorkspaceTab } from './filter-bar'
import { HeaderBar } from './header-bar'
import { InventoryPredictor } from './inventory-predictor'
import { OpsDashboard } from './ops/ops-dashboard'
import { StatusBar } from './status-bar'

function matchesQuery(s: Shipment, q: string) {
  return matchesSupplyQuery(q, [
    s.id,
    s.paperSku,
    s.carrier,
    s.originWarehouseId,
    s.destinationBranchId,
    s.supplierId,
    s.status,
  ])
}

interface CommandDashboardProps {
  initialSession: OperatorSession
}

export function CommandDashboard({ initialSession }: CommandDashboardProps) {
  const cmd = useShipmentCommand()
  const [session] = useState<OperatorSession>(initialSession)
  const [tab, setTab] = useState<WorkspaceTab>('matrix')
  const [filter, setFilter] = useState<StatusFilter>('ALL')
  const [query, setQuery] = useState('')
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [selectedInventoryItemId, setSelectedInventoryItemId] = useState<string | null>(null)
  const closeDrawer = useCallback(() => setDrawerOpen(false), [])

  const inventorySyncSignature = useMemo(
    () =>
      `${cmd.lastTick ?? 0}:${cmd.shipments.map((s) => `${s.id}:${s.status}:${s.reams}`).join('|')}`,
    [cmd.lastTick, cmd.shipments],
  )
  const inventoryCmd = useInventoryCommand(inventorySyncSignature, cmd.syncServerState)

  const handleViewForecast = useCallback((itemId: string) => {
    setSelectedInventoryItemId(itemId)
    setTab('inventory')
  }, [])

  const handleTrackShipment = useCallback((shipmentId: string) => {
    setSelectedId(shipmentId)
    setFilter('ALL')
    setTab('matrix')
  }, [])

  useEffect(() => {
    saveSession(initialSession)
  }, [initialSession])

  const permissions = useMemo(() => getRolePermissions(session.role), [session.role])

  const handleSignOut = useCallback(() => {
    clearSession()
    window.location.assign('/login')
  }, [])

  const q = query.trim().toLowerCase()

  const searched = useMemo(() => (q ? cmd.shipments.filter((s) => matchesQuery(s, q)) : cmd.shipments), [cmd.shipments, q])

  const counts = useMemo(() => {
    const c = { ALL: searched.length } as Record<StatusFilter, number>
    for (const st of SHIPMENT_STATUSES) c[st] = searched.filter((s) => s.status === st).length
    return c
  }, [searched])

  const visibleShipments = useMemo(
    () => (filter === 'ALL' ? searched : searched.filter((s) => s.status === filter)),
    [searched, filter],
  )

  const visibleEvents = useMemo(() => {
    if (filter === 'ALL' && !q) return cmd.events
    const shipmentsById = new Map(cmd.shipments.map((s) => [s.id, s]))
    const visibleIds = new Set(visibleShipments.map((s) => s.id))

    return cmd.events.filter((e) => {
      const linked = e.shipmentId ? shipmentsById.get(e.shipmentId) : undefined
      if (filter !== 'ALL') {
        if (!e.shipmentId || !visibleIds.has(e.shipmentId)) return false
      }
      if (!q) return true
      if (e.shipmentId && visibleIds.has(e.shipmentId)) return true
      return matchesSupplyQuery(q, [
        e.shipmentId,
        e.type,
        e.message,
        humanizeEventMessage(e.message, linked),
        linked?.paperSku,
        linked?.originWarehouseId,
        linked?.destinationBranchId,
        linked?.carrier,
        linked?.status,
      ])
    })
  }, [cmd.events, cmd.shipments, visibleShipments, filter, q])

  const emptyMessage = q || filter !== 'ALL' ? 'No shipments match the current filter and search.' : 'No shipments yet. Dispatch one to begin tracking.'

  return (
    <div className="flex h-dvh flex-col bg-background text-foreground">
      <HeaderBar
        live={cmd.live}
        loading={cmd.loading}
        activeTab={tab}
        session={session}
        permissions={permissions}
        onToggleLive={cmd.toggleLive}
        onReset={cmd.resetDemo}
        onOpenDispatch={() => {
          if (permissions.canDispatch) setDrawerOpen(true)
        }}
        onSignOut={handleSignOut}
      />
      <FilterBar
        tab={tab}
        onTabChange={setTab}
        criticalInventoryCount={inventoryCmd.dashboard?.kpis.criticalCount ?? 0}
        filter={filter}
        onFilterChange={setFilter}
        counts={counts}
        query={query}
        onQueryChange={setQuery}
      />
      <main id={`panel-${tab}`} role="tabpanel" aria-labelledby={`tab-${tab}`} className="flex min-h-0 flex-1 flex-col">
        {tab === 'matrix' ? (
          <OpsDashboard
            shipments={visibleShipments}
            events={visibleEvents}
            inventoryItems={inventoryCmd.dashboard?.items ?? []}
            loading={cmd.loading}
            emptyMessage={emptyMessage}
            now={cmd.lastTick ?? 0}
            canUpdateStatus={permissions.canUpdateStatus}
            selectedId={selectedId}
            onSelect={setSelectedId}
            onViewForecast={handleViewForecast}
            onUpdateStatus={cmd.updateStatus}
            onFlagMissing={cmd.flagMissing}
          />
        ) : tab === 'ledger' ? (
          <EventLedger
            events={visibleEvents}
            shipments={cmd.shipments}
            kpis={cmd.kpis}
            loading={cmd.loading}
            emptyMessage="No events for the current filter."
          />
        ) : (
          <InventoryPredictor
            inventoryCmd={inventoryCmd}
            selectedItemId={selectedInventoryItemId}
            onSelectItem={setSelectedInventoryItemId}
            canDispatch={permissions.canDispatch}
            onTrackShipment={handleTrackShipment}
          />
        )}
      </main>
      <StatusBar
        lastTick={cmd.lastTick}
        shown={
          tab === 'matrix'
            ? visibleShipments.length
            : tab === 'ledger'
              ? visibleEvents.length
              : inventoryCmd.dashboard?.items.length ?? 0
        }
        total={
          tab === 'matrix'
            ? cmd.shipments.length
            : tab === 'ledger'
              ? cmd.events.length
              : inventoryCmd.dashboard?.items.length ?? 0
        }
        unit={tab === 'matrix' ? 'shipments' : tab === 'ledger' ? 'events' : 'hub SKUs'}
      />
      <DispatchDrawer open={drawerOpen} onClose={closeDrawer} onDispatch={cmd.dispatchShipment} />
    </div>
  )
}

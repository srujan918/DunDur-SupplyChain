'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  type OperatorSession,
  clearSession,
  getRolePermissions,
  saveSession,
} from '@/lib/auth/session'
import { lookup } from '@/lib/shipments/reference'
import { SHIPMENT_STATUSES, type Shipment, type StatusFilter } from '@/lib/shipments/types'
import { useShipmentCommand } from '@/lib/shipments/use-shipment-command'
import { DispatchDrawer } from './dispatch-drawer'
import { EventLedger } from './event-ledger'
import { FilterBar, type WorkspaceTab } from './filter-bar'
import { HeaderBar } from './header-bar'
import { KpiStrip } from './kpi-strip'
import { OpsDashboard } from './ops/ops-dashboard'
import { StatusBar } from './status-bar'

function matchesQuery(s: Shipment, q: string) {
  const haystack = [
    s.id,
    s.paperSku,
    s.carrier,
    s.destinationBranchId,
    lookup.branch(s.destinationBranchId)?.name ?? '',
  ]
    .join(' ')
    .toLowerCase()
  return haystack.includes(q)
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
  const closeDrawer = useCallback(() => setDrawerOpen(false), [])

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
    const ids = new Set(visibleShipments.map((s) => s.id))
    return cmd.events.filter((e) => e.shipmentId && ids.has(e.shipmentId))
  }, [cmd.events, visibleShipments, filter, q])

  const emptyMessage = q || filter !== 'ALL' ? 'No shipments match the current filter and search.' : 'No shipments yet. Dispatch one to begin tracking.'

  return (
    <div className="flex h-dvh flex-col bg-background text-foreground">
      <HeaderBar
        live={cmd.live}
        loading={cmd.loading}
        session={session}
        permissions={permissions}
        onToggleLive={cmd.toggleLive}
        onReset={cmd.resetDemo}
        onOpenDispatch={() => {
          if (permissions.canDispatch) setDrawerOpen(true)
        }}
        onSignOut={handleSignOut}
      />
      <KpiStrip kpis={cmd.kpis} />
      <FilterBar
        tab={tab}
        onTabChange={setTab}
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
            loading={cmd.loading}
            emptyMessage={emptyMessage}
            now={cmd.lastTick ?? 0}
            canUpdateStatus={permissions.canUpdateStatus}
            selectedId={selectedId}
            onSelect={setSelectedId}
            onUpdateStatus={cmd.updateStatus}
            onFlagMissing={cmd.flagMissing}
          />
        ) : (
          <EventLedger
            events={visibleEvents}
            shipments={cmd.shipments}
            loading={cmd.loading}
            emptyMessage="No events for the current filter."
          />
        )}
      </main>
      <StatusBar
        lastTick={cmd.lastTick}
        shown={tab === 'matrix' ? visibleShipments.length : visibleEvents.length}
        total={tab === 'matrix' ? cmd.shipments.length : cmd.events.length}
        unit={tab === 'matrix' ? 'shipments' : 'events'}
      />
      <DispatchDrawer open={drawerOpen} onClose={closeDrawer} onDispatch={cmd.dispatchShipment} />
    </div>
  )
}

'use client'

import { useCallback, useState } from 'react'
import type { InventoryForecastItem } from '@/lib/inventoryEngine'
import { useIntervention } from '@/lib/shipments/use-intervention'
import type { Shipment, ShipmentEvent, ShipmentStatus } from '@/lib/shipments/types'
import { FleetMap } from './fleet-map'
import { IncidentFeed } from './incident-feed'
import { QuickSelect } from './quick-select'
import { TelemetryInspector } from './telemetry-inspector'

interface OpsDashboardProps {
  shipments: Shipment[]
  events: ShipmentEvent[]
  inventoryItems?: InventoryForecastItem[]
  loading: boolean
  emptyMessage: string
  now: number
  canUpdateStatus?: boolean
  selectedId: string | null
  onSelect: (id: string) => void
  onViewForecast?: (itemId: string) => void
  onUpdateStatus: (id: string, status: ShipmentStatus) => Promise<unknown>
  onFlagMissing: (id: string) => Promise<unknown>
}

export function OpsDashboard({
  shipments,
  events,
  inventoryItems = [],
  loading,
  emptyMessage,
  now,
  canUpdateStatus = true,
  selectedId,
  onSelect,
  onViewForecast,
  onUpdateStatus,
  onFlagMissing,
}: OpsDashboardProps) {
  const intervention = useIntervention()
  const [focusStopTarget, setFocusStopTarget] = useState<{
    lngLat: [number, number]
    seq: number
  } | null>(null)
  const selected = shipments.find((s) => s.id === selectedId) ?? shipments[0] ?? null
  const activeId = selected?.id ?? null
  const impactedInventoryItem = selected
    ? inventoryItems.find(
        (item) =>
          item.hubId === selected.destinationBranchId &&
          item.sku === selected.paperSku,
      ) ?? null
    : null

  const handleFocusStop = useCallback((lngLat: [number, number]) => {
    setFocusStopTarget((prev) => ({ lngLat, seq: (prev?.seq ?? 0) + 1 }))
  }, [])

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-auto lg:flex-row lg:overflow-hidden">
      <FleetMap
        shipments={shipments}
        selectedId={activeId}
        onSelect={onSelect}
        loading={loading}
        now={now}
        focusStopTarget={focusStopTarget}
      />
      <aside
        aria-label="Shipment operations"
        className="flex min-h-[540px] flex-col gap-3 border-t border-border bg-surface p-3 lg:basis-[42%] lg:overflow-auto lg:border-t-0 lg:border-l"
      >
        <TelemetryInspector
          shipment={selected}
          loading={loading}
          now={now}
          canUpdateStatus={canUpdateStatus}
          impactedInventoryItem={impactedInventoryItem}
          onViewForecast={onViewForecast}
          onUpdateStatus={onUpdateStatus}
          onFlagMissing={onFlagMissing}
          onFocusStop={handleFocusStop}
          reroutePendingId={intervention.pendingId}
          onReroute={intervention.requestReroute}
          onDismissReroute={intervention.dismiss}
        />
        <IncidentFeed
          events={events}
          shipments={shipments}
          loading={loading}
          selectedId={activeId}
          onSelect={onSelect}
        />
        <QuickSelect
          shipments={shipments}
          loading={loading}
          emptyMessage={emptyMessage}
          selectedId={activeId}
          onSelect={onSelect}
        />
      </aside>
    </div>
  )
}

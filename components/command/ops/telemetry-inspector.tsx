'use client'

import { motion } from 'framer-motion'
import type { ReactNode } from 'react'
import {
  formatShipmentNumber,
  getHubLabel,
  getProductLabel,
  getStatusLabel,
  humanizeEventMessage,
} from '@/lib/labels'
import type { InventoryForecastItem } from '@/lib/inventoryEngine'
import { getNextStop, getRouteStops, type RouteStop } from '@/lib/routes'
import { STATUS_META, formatEtaClock, nf } from '@/lib/shipments/format'
import { MAX_KMH, speedKmh } from '@/lib/shipments/telemetry'
import type { Shipment, ShipmentStatus } from '@/lib/shipments/types'
import { cn } from '@/lib/utils'
import { HoldButton } from '../hold-button'
import { RowActionsMenu } from '../row-actions-menu'
import { StatusDot } from '../status-dot'
import { Panel } from './panel'

const glide = { type: 'tween', duration: 0.6, ease: [0.2, 0, 0, 1] } as const

function computeStepperFillPct(stops: RouteStop[], progress: number): number {
  if (stops.length <= 1) return 0
  const clamped = Math.max(0, Math.min(100, progress))
  if (clamped >= 100) return 100
  if (clamped <= 0) return 0

  const spanCount = stops.length - 1
  for (let i = 0; i < spanCount; i++) {
    const startP = stops[i].progress
    const endP = stops[i + 1].progress
    if (clamped <= endP) {
      const localFrac = endP > startP ? (clamped - startP) / (endP - startP) : 0
      return ((i + Math.max(0, Math.min(1, localFrac))) / spanCount) * 100
    }
  }
  return 100
}

interface TelemetryInspectorProps {
  shipment: Shipment | null
  loading: boolean
  now: number
  canUpdateStatus?: boolean
  impactedInventoryItem?: InventoryForecastItem | null
  onViewForecast?: (itemId: string) => void
  onUpdateStatus: (id: string, status: ShipmentStatus) => Promise<unknown>
  onFlagMissing: (id: string) => Promise<unknown>
  onFocusStop?: (lngLat: [number, number]) => void
  reroutePendingId: string | null
  onReroute: (id: string) => void
  onDismissReroute: () => void
}

export function TelemetryInspector({
  shipment: s,
  loading,
  now,
  canUpdateStatus = true,
  impactedInventoryItem = null,
  onViewForecast,
  onUpdateStatus,
  onFlagMissing,
  onFocusStop,
  reroutePendingId,
  onReroute,
  onDismissReroute,
}: TelemetryInspectorProps) {
  if (loading || !s) {
    return (
      <Panel title="Live Telemetry Inspector">
        <div className="flex h-44 items-center justify-center px-4 text-xs text-muted-foreground">
          {loading ? 'Acquiring telemetry' : 'Select a shipment on the map to inspect it.'}
        </div>
      </Panel>
    )
  }

  const kmh = speedKmh(s, now)
  const eta = s.status === 'DELIVERED' ? 'Closed' : s.status === 'MISSING' ? 'Unknown' : formatEtaClock(s.etaIso)
  const closed = s.status === 'MISSING' || s.status === 'DELIVERED'
  const product = getProductLabel(s.paperSku)
  const stops = getRouteStops(s.originWarehouseId, s.destinationBranchId)
  const nextStop = getNextStop(s.originWarehouseId, s.destinationBranchId, s.progress, s.distanceKm)
  const destLabel = getHubLabel(s.destinationBranchId)
  const fillPct = computeStepperFillPct(stops, s.progress)
  const priorityLabel = s.priority === 'CRITICAL' ? 'Critical' : s.priority === 'EXPEDITED' ? 'Expedited' : 'Standard'

  return (
    <Panel
      title={
        <span title={s.id} className="font-sans text-xs font-medium tabular-nums text-foreground normal-case tracking-normal">
          {formatShipmentNumber(s.id)}
          <span className="px-1.5 text-signal">{'•'}</span>
          <span className={cn('text-[11px] font-semibold tracking-[0.03em]', s.priority === 'CRITICAL' ? 'text-destructive' : 'text-muted-foreground')}>
            {priorityLabel}
          </span>
        </span>
      }
      aside={
        <div className="flex items-center gap-3 font-sans text-[11px] tabular-nums">
          <span className="flex items-center gap-2">
            <span
              role="meter"
              aria-label="Current speed"
              aria-valuenow={kmh}
              aria-valuemin={0}
              aria-valuemax={MAX_KMH}
              className="h-1 w-12 overflow-hidden rounded-[1px] bg-hairline"
            >
              <motion.span
                className="block h-full bg-signal"
                initial={false}
                animate={{ width: `${Math.min(100, (kmh / MAX_KMH) * 100)}%` }}
                transition={glide}
              />
            </span>
            <span className="text-foreground">{kmh} KM/H</span>
          </span>
          <span className="text-muted-foreground">
            ETA <span className="text-foreground">{eta}</span>
          </span>
        </div>
      }
    >
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 px-4 py-3">
        <Field label="Route">
          <span className="text-xs">
            {getHubLabel(s.originWarehouseId)}
            <span className="px-1 text-muted-foreground" aria-label="to">{'->'}</span>
            {destLabel}
          </span>
          <span className="font-sans text-[11px] tabular-nums text-muted-foreground">{nf.format(s.distanceKm)} km</span>
        </Field>
        <Field label="Cargo">
          <span title={s.paperSku} className="font-sans text-xs font-medium tabular-nums">
            {product.name}
          </span>
          <span className="text-[11px] text-muted-foreground">
            <span className="font-sans tabular-nums">{nf.format(s.reams)}</span> reams
            {product.isRecycled && ' · Recycled'}
          </span>
        </Field>
        <Field label="Carrier">
          <span className="text-xs">{s.carrier}</span>
          <span className="text-[11px] text-muted-foreground">{humanizeEventMessage(s.checkpoint, s)}</span>
        </Field>
        <Field label="Status">
          <span className={cn('inline-flex items-center gap-2 font-sans text-[11px] font-semibold tracking-[0.03em]', STATUS_META[s.status].text)}>
            <StatusDot className={STATUS_META[s.status].dot} />
            {getStatusLabel(s.status)}
          </span>
        </Field>
      </dl>

      <div className="flex flex-col gap-2 border-t border-hairline px-4 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] tracking-[0.04em] text-muted-foreground uppercase">Corridor Stops</span>
          {s.status === 'DELIVERED' || nextStop === null ? (
            <span className="font-sans text-[11px] font-medium text-status-delivered tabular-nums">
              Completed {'•'} Arrived at {destLabel}
            </span>
          ) : (
            <span className="truncate font-sans text-[11px] font-medium text-foreground tabular-nums" title={`Next: ${nextStop.stop.label} • ${nextStop.remainingKm} km`}>
              Next: {nextStop.stop.label} {'•'} {nextStop.remainingKm} km
            </span>
          )}
        </div>

        <div className="relative pt-1">
          {stops.length > 1 && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-[9px] h-[1px] bg-border"
              style={{
                left: `${50 / stops.length}%`,
                right: `${50 / stops.length}%`,
              }}
            >
              <div
                className="h-full bg-signal transition-[width] duration-300"
                style={{ width: `${fillPct}%` }}
              />
            </div>
          )}

          <div
            className="relative grid gap-1"
            style={{ gridTemplateColumns: `repeat(${stops.length}, minmax(0, 1fr))` }}
          >
            {stops.map((stop) => {
              const reached = s.progress >= stop.progress
              const isNext = nextStop?.stop.id === stop.id && s.status !== 'DELIVERED'

              return (
                <button
                  key={stop.id}
                  type="button"
                  onClick={() => onFocusStop?.([stop.lng, stop.lat])}
                  title={`${stop.label} (${stop.progress}%) — Focus on map`}
                  className="group flex min-w-0 flex-col items-center gap-1 rounded-[2px] py-0.5 text-center transition-colors hover:bg-surface focus-visible:outline-2 focus-visible:outline-signal"
                >
                  <span className="flex h-3 items-center justify-center">
                    {reached ? (
                      <span className="size-2 rounded-full bg-signal" />
                    ) : isNext ? (
                      <span className="size-1.5 rounded-full bg-signal ring-2 ring-signal/35 animate-live-pulse" />
                    ) : (
                      <span className="size-2 rounded-full border border-border bg-background group-hover:border-foreground/50" />
                    )}
                  </span>
                  <span
                    className={cn(
                      'w-full truncate px-0.5 text-[10px] leading-tight',
                      reached || isNext ? 'font-medium text-foreground' : 'text-muted-foreground',
                    )}
                  >
                    {stop.label}
                  </span>
                  <span className="font-sans text-[9px] leading-none text-muted-foreground tabular-nums">
                    {stop.progress}%
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-3 border-t border-hairline px-4 py-2.5">
        <div
          role="progressbar"
          aria-label={`${s.id} progress`}
          aria-valuenow={Math.round(s.progress)}
          aria-valuemin={0}
          aria-valuemax={100}
          className="h-1.5 flex-1 overflow-hidden rounded-[1px] bg-hairline"
        >
          <motion.div className="h-full bg-signal" initial={false} animate={{ width: `${s.progress}%` }} transition={glide} />
        </div>
        <span className="w-10 text-right font-sans text-xs font-medium tabular-nums">{Math.round(s.progress)}%</span>
      </div>

      {(s.status === 'DELAYED' || s.status === 'MISSING') && impactedInventoryItem && (
        <div className="flex items-center justify-between gap-3 border-t border-hairline bg-surface/65 px-4 py-2 text-[11px]">
          <span className="flex min-w-0 items-center gap-2">
            <StatusDot
              className={
                impactedInventoryItem.health === 'CRITICAL'
                  ? 'bg-status-missing'
                  : impactedInventoryItem.health === 'AT_RISK'
                    ? 'bg-status-delayed'
                    : 'bg-status-delivered'
              }
            />
            <span className="truncate font-sans tabular-nums text-foreground">
              <span className="font-medium">Stock Impact:</span>{' '}
              {impactedInventoryItem.hubName} {'·'} {impactedInventoryItem.productName} is{' '}
              <span
                className={cn(
                  'font-semibold',
                  impactedInventoryItem.health === 'CRITICAL'
                    ? 'text-status-missing'
                    : impactedInventoryItem.health === 'AT_RISK'
                      ? 'text-status-delayed'
                      : 'text-status-delivered',
                )}
              >
                {impactedInventoryItem.health === 'CRITICAL'
                  ? 'Critical'
                  : impactedInventoryItem.health === 'AT_RISK'
                    ? 'At Risk'
                    : 'Healthy'}
              </span>{' '}
              <span className="text-muted-foreground">
                ({impactedInventoryItem.daysOfCoverEffective} days cover)
              </span>
            </span>
          </span>
          {onViewForecast && (
            <button
              type="button"
              onClick={() => onViewForecast(impactedInventoryItem.id)}
              className="shrink-0 cursor-pointer font-sans text-[11px] font-semibold text-signal-hover hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              View Forecast
            </button>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-stretch gap-2 border-t border-hairline px-4 py-3">
        <RowActionsMenu
          shipment={s}
          disabled={!canUpdateStatus}
          onUpdateStatus={onUpdateStatus}
          onFlagMissing={onFlagMissing}
          triggerLabel="Update Status"
          showFlagMissing={false}
          triggerClassName="h-8 flex-1 justify-center px-3 text-xs"
        />
        <button
          type="button"
          disabled={s.status === 'DELIVERED' || !canUpdateStatus}
          onClick={() => onReroute(s.id)}
          className="inline-flex h-8 flex-1 items-center justify-center gap-2 rounded-sm border border-border px-3 text-xs font-medium whitespace-nowrap transition-colors hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-40"
        >
          Reroute / Intervene
          <span className="rounded-[2px] bg-surface px-1 font-sans text-[9px] font-medium text-muted-foreground tabular-nums">CP2-4</span>
        </button>
        <HoldButton
          label="Flag Missing"
          holdingLabel="Hold to flag"
          doneLabel="Flagged"
          tone="danger"
          className="flex-1"
          disabled={closed || !canUpdateStatus}
          onConfirm={() => onFlagMissing(s.id)}
        />
      </div>

      {reroutePendingId === s.id && (
        <div role="status" className="flex items-center justify-between gap-3 border-t border-signal/30 bg-signal/[0.06] px-4 py-2">
          <span className="text-[11px] text-signal-hover">Reroute request logged. Routing engine ships in CP2-4.</span>
          <button
            type="button"
            onClick={onDismissReroute}
            className="font-sans text-[10px] font-medium text-muted-foreground hover:text-foreground"
          >
            DISMISS
          </button>
        </div>
      )}
    </Panel>
  )
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="text-[10px] tracking-[0.04em] text-muted-foreground uppercase">{label}</dt>
      <dd className="flex min-w-0 flex-col">{children}</dd>
    </div>
  )
}

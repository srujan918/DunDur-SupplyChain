'use client'

import { AnimatePresence, motion } from 'framer-motion'
import { useMemo } from 'react'
import {
  formatShipmentNumber,
  getEventTypeLabel,
  humanizeEventMessage,
} from '@/lib/labels'
import { formatClock } from '@/lib/shipments/format'
import type { Shipment, ShipmentEvent, ShipmentEventType } from '@/lib/shipments/types'
import { cn } from '@/lib/utils'
import { Panel } from './panel'

const TYPE_TONE: Partial<Record<ShipmentEventType, string>> = {
  DELAY: 'text-status-delayed',
  MISSING: 'text-status-missing',
  DELIVERED: 'text-status-delivered',
  DISPATCHED: 'text-signal-hover',
}

interface IncidentFeedProps {
  events: ShipmentEvent[]
  shipments?: Shipment[]
  loading: boolean
  selectedId: string | null
  onSelect: (id: string) => void
}

export function IncidentFeed({ events, shipments = [], loading, selectedId, onSelect }: IncidentFeedProps) {
  const shipmentsById = useMemo(
    () => new Map(shipments.map((s) => [s.id, s])),
    [shipments],
  )
  const latest = events.filter((e) => e.shipmentId).slice(0, 5)
  const alertCount = latest.filter((e) => e.type === 'DELAY' || e.type === 'MISSING').length

  return (
    <Panel
      title="Live Incident & Status Alerts"
      aside={
        <span className="font-sans text-[10px] font-medium tabular-nums text-muted-foreground">
          {alertCount > 0 ? <span className="text-status-missing">{alertCount} ALERT</span> : 'NOMINAL'} {'/'} LAST 5
        </span>
      }
    >
      <ol aria-live="polite" className="flex max-h-40 flex-col overflow-auto py-1">
        {loading ? (
          <li className="px-4 py-3 text-[11px] text-muted-foreground">Awaiting event stream</li>
        ) : latest.length === 0 ? (
          <li className="px-4 py-3 text-[11px] text-muted-foreground">No shipment events for the current filter.</li>
        ) : (
          <AnimatePresence initial={false}>
            {latest.map((e) => (
              <motion.li
                key={e.id}
                layout
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18, ease: [0.2, 0, 0, 1] }}
              >
                <button
                  type="button"
                  onClick={() => e.shipmentId && onSelect(e.shipmentId)}
                  className={cn(
                    'grid w-full cursor-pointer select-none grid-cols-[5.25rem_4.5rem_6rem_1fr] items-baseline gap-2 px-4 py-1 text-left text-[11px] transition-colors hover:bg-surface/70 focus-visible:outline-2 focus-visible:-outline-offset-2',
                    e.shipmentId === selectedId && 'bg-surface',
                  )}
                >
                  <span className="font-sans text-[11px] font-normal tracking-normal tabular-nums text-muted-foreground">
                    {formatClock(e.ts)}
                  </span>
                  <span
                    title={e.shipmentId ?? undefined}
                    className="font-sans text-[11px] font-medium tracking-[0.01em] tabular-nums"
                  >
                    {e.shipmentId ? formatShipmentNumber(e.shipmentId) : 'SYS'}
                  </span>
                  <span
                    className={cn(
                      'truncate font-sans text-[10px] font-semibold tracking-[0.03em]',
                      TYPE_TONE[e.type] ?? 'text-muted-foreground',
                    )}
                  >
                    {getEventTypeLabel(e.type)}
                  </span>
                  <span className="truncate font-sans text-muted-foreground">
                    {humanizeEventMessage(
                      e.message,
                      e.shipmentId ? shipmentsById.get(e.shipmentId) : undefined,
                    )}
                  </span>
                </button>
              </motion.li>
            ))}
          </AnimatePresence>
        )}
      </ol>
    </Panel>
  )
}

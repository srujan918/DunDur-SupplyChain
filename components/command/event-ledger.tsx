'use client'

import { AnimatePresence, motion } from 'framer-motion'
import { useMemo } from 'react'
import {
  formatShipmentNumber,
  getEventTypeLabel,
  getHubLabel,
  getProductLabel,
  getStatusLabel,
  humanizeEventMessage,
} from '@/lib/labels'
import { formatDateClock, nf } from '@/lib/shipments/format'
import type { Shipment, ShipmentEvent, ShipmentEventType } from '@/lib/shipments/types'
import type { ShipmentKpis } from '@/lib/shipments/use-shipment-command'
import { cn } from '@/lib/utils'
import { KpiStrip } from './kpi-strip'

const TYPE_TONE: Partial<Record<ShipmentEventType, string>> = {
  MISSING: 'text-status-missing',
  DELAY: 'text-status-delayed',
  DELIVERED: 'text-status-delivered',
  SYSTEM: 'text-muted-foreground',
}

const fade = { duration: 0.15, ease: 'easeOut' } as const

function csvCell(value: string | number | null | undefined): string {
  const str = value === null || value === undefined ? '' : String(value)
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

interface EventLedgerProps {
  events: ShipmentEvent[]
  shipments: Shipment[]
  kpis: ShipmentKpis | null
  loading: boolean
  emptyMessage: string
}

const LEDGER_COLS =
  'grid min-w-[780px] grid-cols-[11.5rem_5rem_11.5rem_7.5rem_1fr] items-center gap-3'

export function EventLedger({ events, shipments, kpis, loading, emptyMessage }: EventLedgerProps) {
  const shipmentsById = useMemo(
    () => new Map(shipments.map((s) => [s.id, s])),
    [shipments],
  )

  const handleExportCsv = () => {
    const headers = [
      'timestamp',
      'shipmentId',
      'product',
      'reams',
      'type',
      'message',
      'origin',
      'destination',
      'status',
      'co2Kg',
    ]

    const rows = events.map((e) => {
      const s = e.shipmentId ? shipmentsById.get(e.shipmentId) : undefined
      const origin = s ? getHubLabel(s.originWarehouseId) : ''
      const destination = s ? getHubLabel(s.destinationBranchId) : ''
      const product = s ? getProductLabel(s.paperSku).name : 'Fleet System'

      return [
        csvCell(e.ts),
        csvCell(e.shipmentId ? formatShipmentNumber(e.shipmentId) : 'SYS'),
        csvCell(product),
        csvCell(s?.reams ?? ''),
        csvCell(getEventTypeLabel(e.type)),
        csvCell(humanizeEventMessage(e.message, s)),
        csvCell(origin),
        csvCell(destination),
        csvCell(s ? getStatusLabel(s.status) : ''),
        csvCell(s?.co2Kg ?? ''),
      ].join(',')
    })

    const csvContent = [headers.join(','), ...rows].join('\r\n')
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'dunder-mifflin-audit-ledger.csv'
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }

  return (
    <div className="min-h-0 flex-1 overflow-y-auto font-sans text-[12px]">
      <KpiStrip kpis={kpis} />
      <div className="overflow-x-auto">
        <div className="flex min-w-[780px] flex-col bg-background">
          <div className="flex h-9 items-center justify-between border-b border-hairline bg-surface px-4 font-sans lg:px-6">
          <span className="text-[11px] font-medium text-muted-foreground">
            Audit Ledger <span className="px-1">{'//'}</span>{' '}
            <span className="font-sans font-medium tabular-nums text-foreground">{events.length}</span> visible entries
          </span>
          <button
            type="button"
            disabled={loading || events.length === 0}
            onClick={handleExportCsv}
            className="inline-flex h-6.5 cursor-pointer items-center rounded-[2px] border border-border bg-background px-2.5 text-[11px] font-medium text-foreground transition-colors hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-1 disabled:pointer-events-none disabled:opacity-40"
          >
            Export CSV
          </button>
        </div>
        <div
          className={cn(
            LEDGER_COLS,
            'h-8 border-b border-border bg-background px-4 text-[10px] font-medium tracking-[0.04em] text-muted-foreground uppercase lg:px-6',
          )}
        >
          <span>Timestamp</span>
          <span>Shipment</span>
          <span>Product</span>
          <span>Event</span>
          <span>Message</span>
        </div>
      </div>
      <AnimatePresence initial={false}>
        {loading ? (
          <motion.ol key="skeleton" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={fade} aria-busy="true" className="min-w-[780px]">
            {Array.from({ length: 12 }, (_, i) => (
              <li key={i} className={cn(LEDGER_COLS, 'h-8 border-b border-hairline px-4 lg:px-6')}>
                <span className="animate-skeleton h-2.5 w-28 rounded-sm bg-surface" />
                <span className="animate-skeleton h-2.5 w-12 rounded-sm bg-surface" />
                <span className="animate-skeleton h-2.5 w-28 rounded-sm bg-surface" />
                <span className="animate-skeleton h-2.5 w-20 rounded-sm bg-surface" />
                <span className="animate-skeleton h-2.5 rounded-sm bg-surface" style={{ width: `${30 + ((i * 17) % 45)}%` }} />
              </li>
            ))}
          </motion.ol>
        ) : (
          <motion.ol key="data" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={fade} aria-label="Shipment events, newest first" className="min-w-[780px]">
            {events.length === 0 && <li className="px-6 py-16 text-center font-sans text-xs text-muted-foreground">{emptyMessage}</li>}
            {events.map((e) => {
              const linked = e.shipmentId ? shipmentsById.get(e.shipmentId) : undefined
              const product = linked ? getProductLabel(linked.paperSku) : null
              const shipmentLabel = e.shipmentId ? formatShipmentNumber(e.shipmentId) : 'SYS'
              const displayMessage = humanizeEventMessage(e.message, linked)

              return (
                <motion.li
                  key={e.id}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={fade}
                  className={cn(
                    LEDGER_COLS,
                    'min-h-8 border-b border-hairline px-4 py-1.5 hover:bg-surface/60 lg:px-6',
                  )}
                >
                  <time
                    dateTime={e.ts}
                    className="font-sans text-[12px] font-normal tracking-normal tabular-nums text-muted-foreground"
                  >
                    {formatDateClock(e.ts)}
                  </time>
                  <span
                    title={e.shipmentId ?? 'System'}
                    className="font-sans text-[12px] font-medium tracking-[0.01em] tabular-nums"
                  >
                    {shipmentLabel}
                  </span>
                  {linked && product ? (
                    <span
                      title={`${product.name} (${linked.paperSku})`}
                      className="truncate font-sans text-[12px] font-medium tabular-nums text-foreground"
                    >
                      {product.shortBadge} <span className="text-muted-foreground">{'·'}</span>{' '}
                      <span className="font-normal text-muted-foreground">{nf.format(linked.reams)} reams</span>
                    </span>
                  ) : (
                    <span className="truncate font-sans text-[12px] text-muted-foreground">
                      Fleet System
                    </span>
                  )}
                  <span
                    className={cn(
                      'font-sans text-[11px] font-semibold tracking-[0.03em]',
                      TYPE_TONE[e.type],
                    )}
                  >
                    {getEventTypeLabel(e.type)}
                  </span>
                  <span className="text-pretty font-sans text-xs">{displayMessage}</span>
                </motion.li>
              )
            })}
          </motion.ol>
        )}
      </AnimatePresence>
      </div>
    </div>
  )
}

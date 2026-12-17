'use client'

import { AnimatePresence, motion } from 'framer-motion'
import type { ReactNode } from 'react'
import {
  formatShipmentNumber,
  getHubLabel,
  getProductLabel,
  getStatusLabel,
  getSupplierLabel,
  humanizeEventMessage,
} from '@/lib/labels'
import { STATUS_META, formatEta, nf } from '@/lib/shipments/format'
import type { Shipment, ShipmentStatus } from '@/lib/shipments/types'
import { cn } from '@/lib/utils'
import { RowActionsMenu } from './row-actions-menu'
import { StatusDot } from './status-dot'

export interface MatrixContext {
  now: number
  onUpdateStatus: (id: string, status: ShipmentStatus) => Promise<unknown>
  onFlagMissing: (id: string) => Promise<unknown>
}

export interface MatrixColumn {
  key: string
  header: string
  className?: string
  render: (s: Shipment, ctx: MatrixContext) => ReactNode
}

export const MATRIX_COLUMNS: MatrixColumn[] = [
  {
    key: 'id',
    header: 'ID',
    className: 'w-28',
    render: (s) => (
      <div className="flex flex-col">
        <span title={s.id} className="font-sans text-xs font-medium tabular-nums">
          {formatShipmentNumber(s.id)}
        </span>
        {s.priority !== 'STANDARD' && (
          <span className={cn('font-sans text-[10px] font-semibold tracking-[0.03em] tabular-nums', s.priority === 'CRITICAL' ? 'text-destructive' : 'text-muted-foreground')}>
            {s.priority === 'CRITICAL' ? 'Critical' : 'Expedited'}
          </span>
        )}
      </div>
    ),
  },
  {
    key: 'sku',
    header: 'Product / Qty',
    render: (s) => {
      const product = getProductLabel(s.paperSku)
      return (
        <div className="flex flex-col">
          <span title={s.paperSku} className="font-sans text-xs font-medium tabular-nums">
            {product.name}
          </span>
          <span className="text-[11px] text-muted-foreground">
            <span className="font-sans tabular-nums">{nf.format(s.reams)}</span> reams
          </span>
        </div>
      )
    },
  },
  {
    key: 'route',
    header: 'Route',
    render: (s) => (
      <div className="flex flex-col">
        <span className="text-xs whitespace-nowrap">
          {getHubLabel(s.originWarehouseId)}
          <span className="px-1 text-muted-foreground" aria-label="to">{'>'}</span>
          {getHubLabel(s.destinationBranchId)}
        </span>
        <span className="font-sans text-[11px] tabular-nums text-muted-foreground">{nf.format(s.distanceKm)} km</span>
      </div>
    ),
  },
  {
    key: 'supplier',
    header: 'Supplier / Carrier',
    render: (s) => (
      <div className="flex flex-col">
        <span className="text-xs whitespace-nowrap">{getSupplierLabel(s.supplierId)}</span>
        <span className="text-[11px] whitespace-nowrap text-muted-foreground">{s.carrier}</span>
      </div>
    ),
  },
  {
    key: 'status',
    header: 'Status',
    render: (s) => (
      <span className={cn('inline-flex items-center gap-2 font-sans text-[11px] font-semibold tracking-[0.03em] whitespace-nowrap tabular-nums', STATUS_META[s.status].text)}>
        <StatusDot className={STATUS_META[s.status].dot} />
        {getStatusLabel(s.status)}
      </span>
    ),
  },
  {
    key: 'progress',
    header: 'Progress',
    className: 'w-36',
    render: (s) => (
      <div className="flex items-center gap-2">
        <div
          role="progressbar"
          aria-valuenow={Math.round(s.progress)}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={`${s.id} progress`}
          className="h-[3px] w-20 overflow-hidden rounded-[1px] bg-surface"
        >
          <motion.div
            className={cn('h-full', STATUS_META[s.status].bar)}
            initial={false}
            animate={{ width: `${s.progress}%` }}
            transition={{ type: 'tween', duration: 0.6, ease: [0.2, 0, 0, 1] }}
          />
        </div>
        <span className="w-9 text-right font-sans text-[11px] font-medium tabular-nums">{Math.round(s.progress)}%</span>
      </div>
    ),
  },
  {
    key: 'checkpoint',
    header: 'Checkpoint & ETA',
    render: (s, ctx) => (
      <div className="flex flex-col">
        <span className="text-xs whitespace-nowrap">{humanizeEventMessage(s.checkpoint, s)}</span>
        <span className="font-sans text-[11px] tabular-nums text-muted-foreground">
          {s.status === 'DELIVERED' ? 'Closed' : s.status === 'MISSING' ? 'ETA unknown' : `ETA ${formatEta(s.etaIso, ctx.now)}`}
        </span>
      </div>
    ),
  },
  {
    key: 'actions',
    header: 'Actions',
    className: 'w-24 text-right',
    render: (s, ctx) => (
      <RowActionsMenu shipment={s} onUpdateStatus={ctx.onUpdateStatus} onFlagMissing={ctx.onFlagMissing} />
    ),
  },
]

const fade = { duration: 0.15, ease: 'easeOut' } as const

interface ShipmentMatrixProps extends MatrixContext {
  shipments: Shipment[]
  loading: boolean
  emptyMessage: string
}

export function ShipmentMatrix({ shipments, loading, emptyMessage, ...ctx }: ShipmentMatrixProps) {
  return (
    <div className="min-h-0 flex-1 overflow-auto">
      <table className="w-full min-w-[960px] border-collapse text-left">
        <thead className="sticky top-0 z-10 bg-background">
          <tr className="border-b border-border">
            {MATRIX_COLUMNS.map((c) => (
              <th
                key={c.key}
                scope="col"
                className={cn(
                  'h-8 px-3 text-[10px] font-medium tracking-[0.04em] text-muted-foreground uppercase first:pl-4 last:pr-4 lg:first:pl-6 lg:last:pr-6',
                  c.className,
                )}
              >
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <AnimatePresence initial={false}>
          {loading ? (
            <motion.tbody key="skeleton" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={fade} aria-busy="true">
              {Array.from({ length: 8 }, (_, i) => (
                <tr key={i} className="border-b border-hairline">
                  {MATRIX_COLUMNS.map((c, j) => (
                    <td key={c.key} className="h-12 px-3 first:pl-4 last:pr-4 lg:first:pl-6 lg:last:pr-6">
                      <div className="flex flex-col gap-1.5">
                        <span className="animate-skeleton block h-2.5 rounded-sm bg-surface" style={{ width: `${48 + ((i * 7 + j * 13) % 40)}%` }} />
                        {j % 3 !== 2 && <span className="animate-skeleton block h-2 w-1/3 rounded-sm bg-surface" />}
                      </div>
                    </td>
                  ))}
                </tr>
              ))}
            </motion.tbody>
          ) : (
            <motion.tbody key="data" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={fade}>
              {shipments.length === 0 ? (
                <tr>
                  <td colSpan={MATRIX_COLUMNS.length} className="px-6 py-16 text-center text-xs text-muted-foreground">
                    {emptyMessage}
                  </td>
                </tr>
              ) : (
                shipments.map((s) => (
                  <motion.tr
                    key={s.id}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={fade}
                    className={cn(
                      'border-b border-hairline transition-colors hover:bg-surface/60',
                      s.status === 'MISSING' && 'bg-destructive/[0.035]',
                    )}
                  >
                    {MATRIX_COLUMNS.map((c) => (
                      <td key={c.key} className={cn('h-12 px-3 align-middle first:pl-4 last:pr-4 lg:first:pl-6 lg:last:pr-6', c.className)}>
                        {c.render(s, ctx)}
                      </td>
                    ))}
                  </motion.tr>
                ))
              )}
            </motion.tbody>
          )}
        </AnimatePresence>
      </table>
    </div>
  )
}

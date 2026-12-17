'use client'

import { motion } from 'framer-motion'
import { formatShipmentNumber, getHubLabel, getProductLabel } from '@/lib/labels'
import { STATUS_META, nf } from '@/lib/shipments/format'
import type { Shipment } from '@/lib/shipments/types'
import { cn } from '@/lib/utils'
import { StatusDot } from '../status-dot'
import { Panel } from './panel'

const COLS = 'grid grid-cols-[4.5rem_1rem_1fr_6.5rem] items-center gap-2'

interface QuickSelectProps {
  shipments: Shipment[]
  loading: boolean
  emptyMessage: string
  selectedId: string | null
  onSelect: (id: string) => void
}

export function QuickSelect({ shipments, loading, emptyMessage, selectedId, onSelect }: QuickSelectProps) {
  return (
    <Panel
      title="Quick Shipment Select"
      aside={<span className="font-sans text-[10px] font-medium tabular-nums text-muted-foreground">{shipments.length} LOADS</span>}
      className="flex-1"
      bodyClassName="flex-1"
    >
      <div className={cn(COLS, 'border-b border-hairline px-4 py-1 text-[10px] tracking-[0.04em] text-muted-foreground uppercase')}>
        <span>ID</span>
        <span>
          <span className="sr-only">Status</span>
        </span>
        <span>Route / Cargo</span>
        <span className="text-right">Progress</span>
      </div>
      <ul className="flex min-h-24 flex-1 flex-col overflow-auto py-1">
        {loading ? (
          Array.from({ length: 5 }, (_, i) => (
            <li key={i} className={cn(COLS, 'h-8 px-4')}>
              <span className="animate-skeleton h-2.5 rounded-sm bg-surface" />
              <span className="animate-skeleton size-1.5 rounded-full bg-surface" />
              <span className="animate-skeleton h-2.5 w-2/3 rounded-sm bg-surface" />
              <span className="animate-skeleton h-1 rounded-sm bg-surface" />
            </li>
          ))
        ) : shipments.length === 0 ? (
          <li className="px-4 py-3 text-[11px] text-muted-foreground">{emptyMessage}</li>
        ) : (
          shipments.map((s) => {
            const selected = s.id === selectedId
            return (
              <li key={s.id}>
                <button
                  type="button"
                  onClick={() => onSelect(s.id)}
                  aria-pressed={selected}
                  aria-label={`Inspect ${s.id}, ${STATUS_META[s.status].label}`}
                  className={cn(
                    COLS,
                    'relative h-8 w-full cursor-pointer select-none px-4 text-left transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2',
                    selected ? 'bg-signal/[0.07]' : 'hover:bg-surface/70',
                  )}
                >
                  {selected && <span aria-hidden="true" className="absolute inset-y-1 left-0 w-0.5 bg-signal" />}
                  <span
                    title={s.id}
                    className={cn(
                      'font-sans text-[12px] font-medium tracking-[0.01em] tabular-nums',
                      selected && 'text-signal-hover',
                    )}
                  >
                    {formatShipmentNumber(s.id)}
                  </span>
                  <StatusDot className={STATUS_META[s.status].dot} />
                  <span className="flex min-w-0 items-baseline gap-2 text-[11px]">
                    <span className="truncate">
                      {getHubLabel(s.originWarehouseId)}
                      <span className="px-1 text-muted-foreground">{'>'}</span>
                      {getHubLabel(s.destinationBranchId)}
                    </span>
                    <span
                      title={s.paperSku}
                      className="shrink-0 font-sans text-[10px] tabular-nums text-muted-foreground"
                    >
                      {getProductLabel(s.paperSku).shortBadge} {'·'} {nf.format(s.reams)}
                    </span>
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="h-[3px] flex-1 overflow-hidden rounded-[1px] bg-hairline">
                      <motion.span
                        className={cn('block h-full', STATUS_META[s.status].bar)}
                        initial={false}
                        animate={{ width: `${s.progress}%` }}
                        transition={{ type: 'tween', duration: 0.6, ease: [0.2, 0, 0, 1] }}
                      />
                    </span>
                    <span className="w-8 text-right font-sans text-[10px] font-medium tabular-nums">
                      {Math.round(s.progress)}%
                    </span>
                  </span>
                </button>
              </li>
            )
          })
        )}
      </ul>
    </Panel>
  )
}

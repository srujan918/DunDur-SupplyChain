'use client'

import { motion } from 'framer-motion'
import { useState } from 'react'
import { getStatusLabel } from '@/lib/labels'
import { STATUS_META } from '@/lib/shipments/format'
import { SHIPMENT_STATUSES, type ShipmentStatus, type StatusFilter } from '@/lib/shipments/types'
import { cn } from '@/lib/utils'
import { StatusDot } from './status-dot'

export const WORKSPACE_TABS = [
  { id: 'matrix', label: 'Live Matrix' },
  { id: 'ledger', label: 'Event Ledger' },
  { id: 'inventory', label: 'Inventory Predictor' },
] as const

export type WorkspaceTab = (typeof WORKSPACE_TABS)[number]['id']

const glide = { type: 'tween', duration: 0.22, ease: [0.2, 0, 0, 1] } as const
const FILTERS: StatusFilter[] = ['ALL', ...SHIPMENT_STATUSES]

interface FilterBarProps {
  tab: WorkspaceTab
  onTabChange: (tab: WorkspaceTab) => void
  criticalInventoryCount?: number
  filter: StatusFilter
  onFilterChange: (f: StatusFilter) => void
  counts: Record<StatusFilter, number>
  query: string
  onQueryChange: (q: string) => void
}

export function FilterBar({
  tab,
  onTabChange,
  criticalInventoryCount = 0,
  filter,
  onFilterChange,
  counts,
  query,
  onQueryChange,
}: FilterBarProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-2 lg:px-6">
      <div role="tablist" aria-label="Workspace view" className="flex items-center rounded-sm bg-surface p-0.5">
        {WORKSPACE_TABS.map((t) => {
          const active = tab === t.id
          return (
            <button
              key={t.id}
              role="tab"
              type="button"
              id={`tab-${t.id}`}
              aria-selected={active}
              aria-controls={`panel-${t.id}`}
              onClick={() => onTabChange(t.id)}
              className={cn(
                'relative h-7 cursor-pointer select-none rounded-sm px-3 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-1',
                active ? 'text-signal-foreground' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {active && (
                <motion.span
                  layoutId="tab-pill"
                  transition={glide}
                  className="pointer-events-none absolute inset-0 rounded-sm bg-signal"
                />
              )}
              <span className="relative inline-flex items-center gap-1.5">
                {t.label}
                {t.id === 'inventory' && criticalInventoryCount > 0 && (
                  <span
                    className={cn(
                      'inline-flex min-w-4 items-center justify-center rounded-[2px] px-1 text-[10px] font-semibold tabular-nums',
                      active
                        ? 'bg-background/20 text-signal-foreground'
                        : 'bg-status-missing/12 text-status-missing',
                    )}
                  >
                    {criticalInventoryCount}
                  </span>
                )}
              </span>
            </button>
          )
        })}
      </div>

      {(tab === 'matrix' || tab === 'ledger') && (
        <div className="flex min-w-0 flex-1 flex-wrap items-center justify-end gap-3">
          <div role="radiogroup" aria-label="Filter by status" className="flex flex-wrap items-center gap-0.5">
            {FILTERS.map((f) => {
              const active = filter === f
              return (
                <button
                  key={f}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => onFilterChange(f)}
                  className={cn(
                    'relative inline-flex h-7 cursor-pointer select-none items-center gap-1.5 rounded-sm px-2 font-sans text-[11px] font-medium tracking-[0.03em] transition-colors focus-visible:outline-2 focus-visible:outline-offset-1',
                    active ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  {active && (
                    <motion.span
                      layoutId="filter-pill"
                      transition={glide}
                      className="pointer-events-none absolute inset-0 rounded-sm border border-signal/40 bg-signal/[0.06]"
                    >
                      <span className="absolute inset-x-1.5 bottom-0 h-0.5 bg-signal" />
                    </motion.span>
                  )}
                  <span className="relative inline-flex items-center gap-1.5">
                    {f !== 'ALL' && <StatusDot className={STATUS_META[f as ShipmentStatus].dot} />}
                    {f === 'ALL' ? 'All' : getStatusLabel(f)}
                    <span className="tabular-nums text-muted-foreground">{counts[f]}</span>
                  </span>
                </button>
              )
            })}
          </div>
          <SearchExpand value={query} onChange={onQueryChange} />
        </div>
      )}
    </div>
  )
}

function SearchExpand({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [focused, setFocused] = useState(false)
  const expanded = focused || value.length > 0
  return (
    <div className="flex w-64 justify-end">
      <motion.label
        initial={false}
        animate={{ width: expanded ? '16rem' : '9.5rem' }}
        transition={{ type: 'tween', duration: 0.2, ease: [0.2, 0, 0, 1] }}
        className={cn(
          'flex h-7 items-center gap-2 overflow-hidden rounded-sm border bg-background px-2 transition-colors',
          focused ? 'border-foreground/50' : 'border-border',
        )}
      >
        <svg aria-hidden="true" viewBox="0 0 16 16" className="size-3.5 shrink-0 text-muted-foreground" fill="none" stroke="currentColor" strokeWidth="1">
          <circle cx="7" cy="7" r="4.5" />
          <path d="M10.5 10.5 14 14" />
        </svg>
        <span className="sr-only">Search shipments</span>
        <input
          type="search"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') onChange('')
          }}
          placeholder={expanded ? '#105, A4, recycled, Bengaluru' : 'Search'}
          className="w-full min-w-0 bg-transparent text-[11px] outline-none placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:hidden"
        />
        {value && (
          <button
            type="button"
            onClick={() => onChange('')}
            className="shrink-0 font-sans text-[10px] font-medium text-muted-foreground hover:text-foreground tabular-nums"
            aria-label="Clear search"
          >
            ESC
          </button>
        )}
      </motion.label>
    </div>
  )
}

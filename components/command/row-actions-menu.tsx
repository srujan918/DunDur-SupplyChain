'use client'

import { AnimatePresence, motion } from 'framer-motion'
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { formatShipmentNumber, getStatusLabel } from '@/lib/labels'
import { STATUS_META } from '@/lib/shipments/format'
import { SHIPMENT_STATUSES, type Shipment, type ShipmentStatus } from '@/lib/shipments/types'
import { cn } from '@/lib/utils'
import { HoldButton } from './hold-button'
import { ProgressButton } from './progress-button'
import { StatusDot } from './status-dot'

const MENU_W = 232
const MENU_H_ESTIMATE = 290
const GAP = 4

interface Placement {
  top: number
  left: number
  origin: string
}

interface RowActionsMenuProps {
  shipment: Shipment
  onUpdateStatus: (id: string, status: ShipmentStatus) => Promise<unknown>
  onFlagMissing: (id: string) => Promise<unknown>
  triggerLabel?: string
  triggerClassName?: string
  showFlagMissing?: boolean
  disabled?: boolean
}

export function RowActionsMenu({
  shipment,
  onUpdateStatus,
  onFlagMissing,
  triggerLabel = 'Actions',
  triggerClassName,
  showFlagMissing = true,
  disabled = false,
}: RowActionsMenuProps) {
  const [placement, setPlacement] = useState<Placement | null>(null)
  const [selected, setSelected] = useState<ShipmentStatus | null>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const menuId = useId()
  const open = placement !== null

  const close = useCallback((restoreFocus = true) => {
    setPlacement(null)
    setSelected(null)
    if (restoreFocus) triggerRef.current?.focus()
  }, [])

  const toggle = () => {
    if (open) return close()
    const rect = triggerRef.current?.getBoundingClientRect()
    if (!rect) return
    const openUp = rect.bottom + GAP + MENU_H_ESTIMATE > window.innerHeight && rect.top - GAP - MENU_H_ESTIMATE > 0
    const alignLeft = rect.left + MENU_W <= window.innerWidth - 8
    const left = alignLeft ? rect.left : Math.max(8, rect.right - MENU_W)
    setPlacement({
      left,
      top: openUp ? rect.top - GAP : rect.bottom + GAP,
      origin: `${openUp ? 'bottom' : 'top'} ${alignLeft ? 'left' : 'right'}`,
    })
  }

  useEffect(() => {
    if (!open) return
    const onPointer = (e: PointerEvent) => {
      const t = e.target as Node
      if (menuRef.current?.contains(t) || triggerRef.current?.contains(t)) return
      close(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    const onScroll = (e: Event) => {
      if (menuRef.current?.contains(e.target as Node)) return
      close(false)
    }
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', onScroll)
    menuRef.current?.querySelector<HTMLElement>('[role="radio"]')?.focus()
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', onScroll)
    }
  }, [open, close])

  const options = SHIPMENT_STATUSES.filter((s) => s !== shipment.status && s !== 'MISSING')
  const openUp = placement?.origin.startsWith('bottom')
  const isDisabled = disabled || shipment.status === 'DELIVERED'

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        disabled={isDisabled}
        onClick={toggle}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={`${triggerLabel} for ${shipment.id}`}
        className={cn(
          'inline-flex h-7 items-center gap-1.5 rounded-sm border px-2 text-[11px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 disabled:pointer-events-none disabled:opacity-40',
          open ? 'border-foreground/40 bg-surface' : 'border-border hover:bg-surface',
          triggerClassName,
        )}
      >
        {triggerLabel}
        <svg aria-hidden="true" viewBox="0 0 10 10" className="size-2.5" fill="none" stroke="currentColor" strokeWidth="1">
          <path d="M2 3.5 5 6.5 8 3.5" />
        </svg>
      </button>

      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {placement && (
              <motion.div
                ref={menuRef}
                id={menuId}
                role="dialog"
                aria-label={`Update ${shipment.id}`}
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.97, transition: { duration: 0.1 } }}
                transition={{ type: 'tween', duration: 0.14, ease: [0.2, 0, 0, 1] }}
                style={{
                  position: 'fixed',
                  left: placement.left,
                  top: placement.top,
                  width: MENU_W,
                  transformOrigin: placement.origin,
                  translateY: openUp ? '-100%' : 0,
                }}
                className="z-50 flex flex-col rounded-md border border-border bg-popover text-popover-foreground"
              >
                <div className="flex items-center justify-between border-b border-hairline px-3 py-2">
                  <span title={shipment.id} className="font-sans text-[11px] font-medium tabular-nums">
                    {formatShipmentNumber(shipment.id)}
                  </span>
                  <span className={cn('inline-flex items-center gap-1.5 font-sans text-[10px] font-semibold tracking-[0.03em] tabular-nums', STATUS_META[shipment.status].text)}>
                    <StatusDot className={STATUS_META[shipment.status].dot} />
                    {getStatusLabel(shipment.status)}
                  </span>
                </div>

                <div role="radiogroup" aria-label="New status" className="flex flex-col p-1">
                  <span className="px-2 pt-1 pb-1.5 text-[10px] font-medium tracking-wide text-muted-foreground uppercase">
                    Move to
                  </span>
                  {options.map((s) => {
                    const checked = selected === s
                    return (
                      <button
                        key={s}
                        type="button"
                        role="radio"
                        aria-checked={checked}
                        onClick={() => setSelected(s)}
                        className={cn(
                          'flex h-7 items-center gap-2 rounded-sm px-2 text-left font-sans text-[11px] font-medium tracking-[0.03em] transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 tabular-nums',
                          checked ? 'bg-surface text-foreground' : 'text-muted-foreground hover:bg-surface hover:text-foreground',
                        )}
                      >
                        <span
                          aria-hidden="true"
                          className={cn('flex size-3 items-center justify-center rounded-full border', checked ? 'border-foreground' : 'border-input')}
                        >
                          {checked && <span className="size-1.5 rounded-full bg-foreground" />}
                        </span>
                        <StatusDot className={STATUS_META[s].dot} />
                        {getStatusLabel(s)}
                      </button>
                    )
                  })}
                </div>

                <div className="flex flex-col gap-2 border-t border-hairline p-2">
                  <ProgressButton
                    label="Update Status"
                    pendingLabel="Updating"
                    doneLabel="Status updated"
                    disabled={!selected}
                    className="w-full disabled:opacity-40 data-[phase=done]:opacity-100 data-[phase=pending]:opacity-100"
                    onAction={async () => {
                      if (!selected) return false
                      await onUpdateStatus(shipment.id, selected)
                      return true
                    }}
                    onSettled={() => close()}
                  />
                  {showFlagMissing && shipment.status !== 'MISSING' && shipment.status !== 'DELIVERED' && (
                    <HoldButton
                      label="Flag Missing"
                      holdingLabel="Hold to flag"
                      doneLabel="Flagged"
                      tone="danger"
                      className="w-full"
                      onConfirm={async () => {
                        await onFlagMissing(shipment.id)
                        close()
                      }}
                    />
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </>
  )
}

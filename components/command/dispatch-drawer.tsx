'use client'

import { AnimatePresence, motion } from 'framer-motion'
import { type ReactNode, useEffect, useId, useRef, useState } from 'react'
import { getHubLabel, getProductLabel } from '@/lib/labels'
import { BRANCHES, CARRIERS, PAPER_SKUS, SUPPLIERS, WAREHOUSES, estimateCo2Kg } from '@/lib/shipments/reference'
import { nf1 } from '@/lib/shipments/format'
import { type DispatchInput, type MutationResult, PRIORITIES } from '@/lib/shipments/types'
import { ProgressButton } from './progress-button'

const EMPTY_FORM: DispatchInput = {
  paperSku: PAPER_SKUS[0].id,
  reams: 500,
  originWarehouseId: WAREHOUSES[0].id,
  destinationBranchId: '',
  supplierId: SUPPLIERS[0].id,
  carrier: CARRIERS[0],
  priority: 'STANDARD',
  distanceKm: '',
}

const ease = [0.2, 0, 0, 1] as const

interface DispatchDrawerProps {
  open: boolean
  onClose: () => void
  onDispatch: (input: DispatchInput) => Promise<MutationResult>
}

export function DispatchDrawer({ open, onClose, onDispatch }: DispatchDrawerProps) {
  const [form, setForm] = useState<DispatchInput>(EMPTY_FORM)
  const [errors, setErrors] = useState<string[]>([])
  const panelRef = useRef<HTMLDivElement>(null)
  const titleId = useId()

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    const t = setTimeout(() => panelRef.current?.querySelector<HTMLElement>('select, input')?.focus(), 60)
    return () => {
      document.removeEventListener('keydown', onKey)
      clearTimeout(t)
    }
  }, [open, onClose])

  const set = <K extends keyof DispatchInput>(key: K, value: DispatchInput[K]) => setForm((f) => ({ ...f, [key]: value }))
  const num = (v: string) => (v === '' ? '' : Number(v))

  const co2 = typeof form.reams === 'number' && typeof form.distanceKm === 'number' ? estimateCo2Kg(form.reams, form.distanceKm) : null

  const submit = async () => {
    setErrors([])
    const res = await onDispatch(form)
    if (!res.ok) {
      setErrors(res.errors)
      return false
    }
    return true
  }

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-40">
          <motion.div
            className="absolute inset-0 bg-foreground/20"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
            aria-hidden="true"
          />
          <motion.div
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'tween', duration: 0.24, ease }}
            className="absolute inset-y-0 right-0 flex w-full max-w-md flex-col border-l border-border bg-background"
          >
            <div className="flex items-center justify-between border-b border-border px-5 py-3">
              <div className="flex flex-col">
                <h2 id={titleId} className="text-sm font-semibold">Dispatch Shipment</h2>
                <span className="font-sans text-[11px] text-muted-foreground tabular-nums">POST /shipments</span>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="inline-flex h-7 items-center rounded-sm border border-border px-2 text-[11px] hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-1"
              >
                Close
              </button>
            </div>

            <form
              className="flex min-h-0 flex-1 flex-col overflow-y-auto"
              onSubmit={(e) => e.preventDefault()}
              noValidate
            >
              <AnimatePresence initial={false}>
                {errors.length > 0 && (
                  <motion.div
                    role="alert"
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ type: 'tween', duration: 0.18, ease }}
                    className="overflow-hidden"
                  >
                    <div className="flex flex-col gap-1 bg-destructive px-5 py-3 text-destructive-foreground">
                      <span className="text-xs font-semibold">Dispatch rejected. Fix {errors.length === 1 ? 'this field' : `${errors.length} fields`} and resubmit.</span>
                      <ul className="flex flex-col gap-0.5 text-xs">
                        {errors.map((e) => (
                          <li key={e}>{e}</li>
                        ))}
                      </ul>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              <div className="grid grid-cols-2 gap-x-3 gap-y-4 px-5 py-5">
                <Field label="Paper Product" name="paperSku" span>
                  <select value={form.paperSku} onChange={(e) => set('paperSku', e.target.value)} className={inputCls}>
                    {PAPER_SKUS.map((p) => (
                      <option key={p.id} value={p.id}>{getProductLabel(p.id).name} ({p.label})</option>
                    ))}
                  </select>
                </Field>
                <Field label="Reams" name="reams">
                  <input type="number" inputMode="numeric" min={1} value={form.reams} onChange={(e) => set('reams', num(e.target.value))} className={inputCls} />
                </Field>
                <Field label="Priority" name="priority">
                  <select value={form.priority} onChange={(e) => set('priority', e.target.value as DispatchInput['priority'])} className={inputCls}>
                    {PRIORITIES.map((p) => (
                      <option key={p} value={p}>
                        {p === 'CRITICAL' ? 'Critical' : p === 'EXPEDITED' ? 'Expedited' : 'Standard'}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Origin Hub" name="originWarehouseId">
                  <select value={form.originWarehouseId} onChange={(e) => set('originWarehouseId', e.target.value)} className={inputCls}>
                    {WAREHOUSES.map((w) => <option key={w.id} value={w.id}>{getHubLabel(w.id)}</option>)}
                  </select>
                </Field>
                <Field label="Destination Branch" name="destinationBranchId">
                  <select value={form.destinationBranchId} onChange={(e) => set('destinationBranchId', e.target.value)} className={inputCls}>
                    <option value="">Select branch</option>
                    {BRANCHES.map((b) => <option key={b.id} value={b.id}>{getHubLabel(b.id)}</option>)}
                  </select>
                </Field>
                <Field label="Supplier" name="supplierId" span>
                  <select value={form.supplierId} onChange={(e) => set('supplierId', e.target.value)} className={inputCls}>
                    {SUPPLIERS.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.recycledPct}% recycled)</option>)}
                  </select>
                </Field>
                <Field label="Carrier" name="carrier">
                  <select value={form.carrier} onChange={(e) => set('carrier', e.target.value)} className={inputCls}>
                    {CARRIERS.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </Field>
                <Field label="Distance (km)" name="distanceKm">
                  <input type="number" inputMode="numeric" min={1} value={form.distanceKm} onChange={(e) => set('distanceKm', num(e.target.value))} placeholder="e.g. 210" className={inputCls} />
                </Field>
              </div>

              <div className="mx-5 flex items-center justify-between border-t border-hairline py-3 text-xs">
                <span className="text-muted-foreground">Est. freight footprint <span className="font-sans text-[10px] font-medium tabular-nums">SDG 13</span></span>
                <span className="font-sans font-medium tabular-nums">{co2 === null ? '--' : `${nf1.format(co2)} kg CO2e`}</span>
              </div>
            </form>

            <div className="flex items-center justify-end gap-2 border-t border-border px-5 py-3">
              <button
                type="button"
                onClick={() => {
                  setForm(EMPTY_FORM)
                  setErrors([])
                }}
                className="inline-flex h-8 items-center rounded-sm border border-border px-3 text-xs font-medium hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2"
              >
                Clear
              </button>
              <ProgressButton
                label="Dispatch Shipment"
                pendingLabel="Dispatching"
                doneLabel="Dispatched"
                onAction={submit}
                onSettled={() => {
                  setForm(EMPTY_FORM)
                  onClose()
                }}
              />
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  )
}

const inputCls =
  'h-8 w-full rounded-sm border border-input bg-background px-2 text-xs tabular-nums outline-none transition-colors focus:border-foreground/60 focus-visible:outline-2 focus-visible:outline-offset-1'

function Field({ label, name, span, children }: { label: string; name: string; span?: boolean; children: ReactNode }) {
  return (
    <label className={span ? 'col-span-2 flex flex-col gap-1.5' : 'flex flex-col gap-1.5'}>
      <span className="flex items-baseline justify-between text-[11px] font-medium">
        {label}
        <span className="font-sans text-[10px] font-normal text-muted-foreground tabular-nums">{name}</span>
      </span>
      {children}
    </label>
  )
}

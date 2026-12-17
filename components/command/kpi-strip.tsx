import { nf, nf1 } from '@/lib/shipments/format'
import type { ShipmentKpis } from '@/lib/shipments/use-shipment-command'
import { cn } from '@/lib/utils'

interface KpiCell {
  key: string
  label: string
  tag?: string
  value: (k: ShipmentKpis) => string
  unit?: string
  detail: (k: ShipmentKpis) => string
  alert?: (k: ShipmentKpis) => boolean
}

export const KPI_CELLS: KpiCell[] = [
  {
    key: 'active',
    label: 'Active Shipments',
    value: (k) => nf.format(k.active),
    detail: (k) => `${k.inTransit} in transit`,
  },
  {
    key: 'alerts',
    label: 'Delayed / Missing',
    value: (k) => nf.format(k.alerts),
    detail: (k) => `${k.delayed} delayed, ${k.missing} missing`,
    alert: (k) => k.alerts > 0,
  },
  {
    key: 'ontime',
    label: 'On-Time Rate',
    value: (k) => nf1.format(k.onTimeRate),
    unit: '%',
    detail: () => 'across all tracked loads',
  },
  {
    key: 'co2',
    label: 'Freight Footprint',
    tag: 'SDG 13',
    value: (k) => nf1.format(k.totalCo2Kg),
    unit: 'kg CO2e',
    detail: () => 'total CO₂e tracked',
  },
]

function KpiCard({ cell, kpis }: { cell: KpiCell; kpis: ShipmentKpis | null }) {
  const alert = kpis && cell.alert?.(kpis)
  return (
    <div className="flex h-full min-w-0 flex-col justify-between bg-background px-4 py-3 lg:px-6">
      <div className="flex min-h-[16px] items-center justify-between gap-2">
        <span className="text-[11px] font-medium tracking-[0.04em] text-muted-foreground uppercase">
          {cell.label}
        </span>
        {cell.tag && (
          <span className="font-sans text-[10px] font-medium tracking-[0.04em] text-muted-foreground tabular-nums">
            {cell.tag}
          </span>
        )}
      </div>
      {kpis ? (
        <>
          <div
            className={cn(
              'mt-1 flex items-baseline gap-1.5 font-sans text-xl font-semibold tabular-nums',
              alert && 'text-destructive',
            )}
          >
            {cell.value(kpis)}
            {cell.unit && (
              <span className="text-xs font-normal text-muted-foreground">{cell.unit}</span>
            )}
          </div>
          <span
            className={cn(
              'mt-1 font-sans text-xs tabular-nums text-muted-foreground',
              alert && 'text-destructive',
            )}
          >
            {cell.detail(kpis)}
          </span>
        </>
      ) : (
        <>
          <span className="animate-skeleton mt-2 h-5 w-16 rounded-sm bg-surface" />
          <span className="animate-skeleton mt-1.5 h-3 w-28 rounded-sm bg-surface" />
        </>
      )}
    </div>
  )
}

export function KpiStrip({ kpis }: { kpis: ShipmentKpis | null }) {
  const topRow = KPI_CELLS.slice(0, 2)
  const bottomRow = KPI_CELLS.slice(2, 4)

  return (
    <section
      aria-label="Key metrics"
      className="w-full border-b border-[var(--border)] bg-background"
    >
      <div className="grid w-full grid-cols-1 divide-y divide-[var(--border)] border-b border-[var(--border)] sm:grid-cols-2 sm:divide-x sm:divide-y-0">
        {topRow.map((cell) => (
          <KpiCard key={cell.key} cell={cell} kpis={kpis} />
        ))}
      </div>
      <div className="grid w-full grid-cols-1 divide-y divide-[var(--border)] sm:grid-cols-2 sm:divide-x sm:divide-y-0">
        {bottomRow.map((cell) => (
          <KpiCard key={cell.key} cell={cell} kpis={kpis} />
        ))}
      </div>
    </section>
  )
}

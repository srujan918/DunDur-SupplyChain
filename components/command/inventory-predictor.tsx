'use client'

import { useEffect, useMemo, useState } from 'react'
import type {
  InventoryForecastItem,
  InventoryHealth,
} from '@/lib/inventoryEngine'
import { formatShipmentNumber, matchesSupplyQuery } from '@/lib/labels'
import { formatClock, nf, nf1 } from '@/lib/shipments/format'
import type { InventoryCommand } from '@/lib/shipments/use-inventory-command'
import { cn } from '@/lib/utils'
import { Panel } from './ops/panel'
import { StatusDot } from './status-dot'

type HealthFilter = 'ALL' | InventoryHealth

const HEALTH_META: Record<
  InventoryHealth,
  { label: string; dot: string; text: string }
> = {
  CRITICAL: {
    label: 'Critical',
    dot: 'bg-status-missing',
    text: 'text-status-missing',
  },
  AT_RISK: {
    label: 'At Risk',
    dot: 'bg-status-delayed',
    text: 'text-status-delayed',
  },
  HEALTHY: {
    label: 'Healthy',
    dot: 'bg-status-delivered',
    text: 'text-status-delivered',
  },
}

const SURGE_OPTIONS = [0, 25, 50] as const

interface InventoryPredictorProps {
  inventoryCmd: InventoryCommand
  selectedItemId: string | null
  onSelectItem: (id: string) => void
  canDispatch: boolean
  onTrackShipment: (shipmentId: string) => void
}

export function InventoryPredictor({
  inventoryCmd,
  selectedItemId,
  onSelectItem,
  canDispatch,
  onTrackShipment,
}: InventoryPredictorProps) {
  const { dashboard, loading, simulating, llmStatus, brief, briefLoading } =
    inventoryCmd
  const [healthFilter, setHealthFilter] = useState<HealthFilter>('ALL')
  const [search, setSearch] = useState('')
  const [reamDrafts, setReamDrafts] = useState<Record<string, string>>({})
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null)
  const [queueError, setQueueError] = useState<string | null>(null)
  const [dispatchedNotice, setDispatchedNotice] = useState<{
    orderNumber: string
    shipmentId: string
    shipmentNumber: string
    hubName: string
    productName: string
    reams: number
  } | null>(null)

  const items = dashboard?.items ?? []

  const filteredItems = useMemo(() => {
    const q = search.trim()
    return items.filter((item) => {
      if (healthFilter !== 'ALL' && item.health !== healthFilter) return false
      if (!q) return true
      return matchesSupplyQuery(q, [
        item.id,
        item.hubId,
        item.hubName,
        item.sku,
        item.productName,
        item.supplierName,
        item.health,
        ...item.impactedByShipments.flatMap((s) => [
          s.shipmentId,
          s.orderNumber,
          s.status,
          s.checkpoint,
        ]),
      ])
    })
  }, [items, healthFilter, search])

  const selectedItem =
    items.find((i) => i.id === selectedItemId) ??
    filteredItems[0] ??
    items[0] ??
    null

  const healthCounts = useMemo(() => {
    return {
      ALL: items.length,
      CRITICAL: items.filter((i) => i.health === 'CRITICAL').length,
      AT_RISK: items.filter((i) => i.health === 'AT_RISK').length,
      HEALTHY: items.filter((i) => i.health === 'HEALTHY').length,
    }
  }, [items])

  const recommendations = dashboard?.recommendations ?? []

  // Sync default ream inputs for visible pending recommendations without clobbering edited values
  useEffect(() => {
    if (recommendations.length === 0) return
    setReamDrafts((prev) => {
      const next = { ...prev }
      let changed = false
      for (const rec of recommendations) {
        if (next[rec.inventoryItemId] === undefined) {
          next[rec.inventoryItemId] = String(rec.recommendedReams)
          changed = true
        }
      }
      return changed ? next : prev
    })
  }, [recommendations])

  const handleSurge = (pct: number) => {
    setQueueError(null)
    void inventoryCmd.runSimulation('SET_SURGE', pct)
  }

  const handleAdvanceDay = () => {
    setQueueError(null)
    void inventoryCmd.runSimulation('ADVANCE_DAY')
  }

  const handleResetSim = () => {
    setQueueError(null)
    setDispatchedNotice(null)
    setReamDrafts({})
    void inventoryCmd.runSimulation('RESET_SIM')
  }

  const handleApprove = async (
    inventoryItemId: string,
    orderNumber: string,
    fallbackReams: number,
  ) => {
    setQueueError(null)
    setBusyOrderId(inventoryItemId)
    const rawDraft = reamDrafts[inventoryItemId]
    const parsedReams =
      rawDraft !== undefined && rawDraft.trim() !== ''
        ? Number(rawDraft)
        : fallbackReams

    const res = await inventoryCmd.approveRestock({
      inventoryItemId,
      orderNumber,
      reams: parsedReams,
    })

    setBusyOrderId(null)
    if (!res.ok) {
      setQueueError(res.errors[0] ?? 'Unable to dispatch restock load.')
      return
    }

    if (res.shipment) {
      setDispatchedNotice({
        orderNumber: res.order.orderNumber,
        shipmentId: res.shipment.id,
        shipmentNumber: formatShipmentNumber(res.shipment.id),
        hubName: res.order.hubName,
        productName: res.order.productName,
        reams: res.order.approvedReams,
      })
    }
  }

  const handleDismiss = async (inventoryItemId: string, orderNumber: string) => {
    setQueueError(null)
    setBusyOrderId(inventoryItemId)
    const res = await inventoryCmd.dismissRestock({
      inventoryItemId,
      orderNumber,
    })
    setBusyOrderId(null)
    if (!res.ok) {
      setQueueError(res.errors[0] ?? 'Unable to dismiss recommendation.')
    }
  }

  const kpis = dashboard?.kpis
  const sim = dashboard?.simulation

  return (
    <div className="min-h-0 flex-1 overflow-y-auto bg-background pb-8">
      {/* Top Simulation Control Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-surface px-4 py-2.5 lg:px-6">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-medium tracking-[0.04em] text-muted-foreground uppercase">
              Demand Surge
            </span>
            <div
              role="group"
              aria-label="Demand surge scenario"
              className="inline-flex rounded-sm border border-border bg-background p-0.5"
            >
              {SURGE_OPTIONS.map((pct) => {
                const active = (sim?.demandSurgePercent ?? 0) === pct
                return (
                  <button
                    key={pct}
                    type="button"
                    disabled={simulating || loading}
                    onClick={() => handleSurge(pct)}
                    className={cn(
                      'h-6 cursor-pointer select-none rounded-[2px] px-2.5 font-sans text-[11px] font-medium tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-offset-1',
                      active
                        ? 'bg-signal text-signal-foreground'
                        : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {pct === 0 ? '0%' : `+${pct}%`}
                  </button>
                )
              })}
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={simulating || loading}
              onClick={handleAdvanceDay}
              className="inline-flex h-7 cursor-pointer select-none items-center rounded-sm border border-border bg-background px-2.5 font-sans text-[11px] font-medium tabular-nums text-foreground transition-colors hover:bg-surface disabled:opacity-50"
            >
              +1 Day
            </button>
            <button
              type="button"
              disabled={simulating || loading}
              onClick={handleResetSim}
              className="inline-flex h-7 cursor-pointer select-none items-center rounded-sm border border-border bg-background px-2.5 font-sans text-[11px] font-medium text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
            >
              Reset Forecast
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 font-sans text-[11px] tabular-nums text-muted-foreground">
          <span>
            Horizon:{' '}
            <span className="font-medium text-foreground">
              Day +{sim?.simulatedDayOffset ?? 0}
            </span>
          </span>
          <span aria-hidden="true" className="text-border">
            |
          </span>
          <span>95% target {'·'} Z = 1.65</span>
        </div>
      </div>

      {/* 4-Column Predictor KPI Strip */}
      <section
        aria-label="Inventory predictor metrics"
        className="grid w-full grid-cols-1 divide-y divide-border border-b border-border sm:grid-cols-2 sm:divide-x lg:grid-cols-4 lg:divide-y-0"
      >
        <PredictorKpiCell
          label="At Risk / Critical"
          value={
            kpis ? nf.format(kpis.criticalCount + kpis.atRiskCount) : '--'
          }
          detail={
            kpis
              ? `${kpis.criticalCount} critical, ${kpis.atRiskCount} at risk`
              : 'loading forecast'
          }
          alert={Boolean(kpis && kpis.criticalCount > 0)}
        />
        <PredictorKpiCell
          label="Stockouts < 7 Days"
          value={kpis ? nf.format(kpis.stockoutsUnder7Days) : '--'}
          detail="SKUs depleting inside 7-day window"
          alert={Boolean(kpis && kpis.stockoutsUnder7Days > 0)}
        />
        <PredictorKpiCell
          label="Recommended Reams"
          value={kpis ? nf.format(kpis.totalRecommendedReams) : '--'}
          unit="reams"
          detail={
            kpis
              ? `${nf1.format(kpis.recycledRecommendedSharePct)}% recycled share`
              : 'computing restock'
          }
        />
        <PredictorKpiCell
          label="Avg Days of Cover"
          value={kpis ? nf1.format(kpis.avgDaysOfCover) : '--'}
          unit="days"
          detail={
            kpis
              ? `across ${kpis.totalItems} hub SKUs`
              : 'calculating days cover'
          }
        />
      </section>

      {/* Main 2-Column Workspace */}
      <div className="grid grid-cols-1 items-start gap-4 p-3 lg:p-4 xl:grid-cols-[1.15fr_1fr]">
        {/* Left: Hub x Product Forecast Table */}
        <Panel
          title="Hub × Product Forecast"
          aside={
            <span className="font-sans text-[10px] font-medium tabular-nums text-muted-foreground">
              {filteredItems.length} OF {items.length} ITEMS
            </span>
          }
          className="h-auto min-h-fit shrink-0"
          bodyClassName="h-auto"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline px-3 py-2">
            <div className="flex flex-wrap items-center gap-1">
              {(['ALL', 'CRITICAL', 'AT_RISK', 'HEALTHY'] as HealthFilter[]).map(
                (f) => {
                  const active = healthFilter === f
                  const label =
                    f === 'ALL' ? 'All' : HEALTH_META[f].label
                  return (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setHealthFilter(f)}
                      className={cn(
                        'inline-flex h-6 cursor-pointer select-none items-center gap-1.5 rounded-sm border px-2 font-sans text-[11px] font-medium transition-colors',
                        active
                          ? 'border-signal/50 bg-signal/[0.08] text-foreground'
                          : 'border-transparent text-muted-foreground hover:text-foreground',
                      )}
                    >
                      {f !== 'ALL' && (
                        <StatusDot className={HEALTH_META[f].dot} />
                      )}
                      {label}
                      <span className="tabular-nums text-muted-foreground">
                        {healthCounts[f]}
                      </span>
                    </button>
                  )
                },
              )}
            </div>

            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search A4, recycled, Pune, #106"
              aria-label="Filter inventory items"
              className="h-7 w-full rounded-sm border border-border bg-background px-2.5 font-sans text-[11px] outline-none placeholder:text-muted-foreground focus:border-foreground/50 sm:w-56"
            />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left font-sans text-xs tabular-nums">
              <thead className="border-b border-hairline bg-surface text-[10px] font-medium tracking-[0.04em] text-muted-foreground uppercase">
                <tr>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">Hub</th>
                  <th className="px-3 py-2">Product</th>
                  <th className="px-3 py-2 text-right">On Hand</th>
                  <th className="px-3 py-2 text-right">Daily Burn</th>
                  <th className="px-3 py-2 text-right">Reorder Pt</th>
                  <th className="px-3 py-2 text-right">Cover</th>
                  <th className="px-3 py-2">Disruption</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {loading && items.length === 0 ? (
                  <tr>
                    <td
                      colSpan={8}
                      className="px-3 py-8 text-center text-xs text-muted-foreground"
                    >
                      Computing hub inventory forecasts...
                    </td>
                  </tr>
                ) : filteredItems.length === 0 ? (
                  <tr>
                    <td
                      colSpan={8}
                      className="px-3 py-8 text-center text-xs text-muted-foreground"
                    >
                      No hub SKUs match the current filter.
                    </td>
                  </tr>
                ) : (
                  filteredItems.map((item) => {
                    const selected = selectedItem?.id === item.id
                    const meta = HEALTH_META[item.health]
                    const impact = item.impactedByShipments[0]
                    return (
                      <tr
                        key={item.id}
                        onClick={() => onSelectItem(item.id)}
                        className={cn(
                          'cursor-pointer transition-colors',
                          selected
                            ? 'bg-signal/[0.07]'
                            : 'hover:bg-surface/65',
                        )}
                      >
                        <td className="relative px-3 py-2 whitespace-nowrap">
                          {selected && (
                            <span
                              aria-hidden="true"
                              className="absolute inset-y-0 left-0 w-0.5 bg-signal"
                            />
                          )}
                          <span
                            className={cn(
                              'inline-flex items-center gap-1.5 text-[11px] font-semibold',
                              meta.text,
                            )}
                          >
                            <StatusDot className={meta.dot} />
                            {meta.label}
                          </span>
                        </td>
                        <td className="px-3 py-2 font-medium whitespace-nowrap text-foreground">
                          {item.hubName}
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <span className="text-foreground">
                              {item.productName}
                            </span>
                            {item.isRecycled && (
                              <span className="rounded-[2px] border border-status-delivered/30 bg-status-delivered/10 px-1 py-0.2 text-[10px] font-medium text-status-delivered">
                                Recycled
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-3 py-2 text-right whitespace-nowrap">
                          <span className="font-medium text-foreground">
                            {nf.format(item.onHandReams)}
                          </span>
                          {item.incomingHealthyReams > 0 && (
                            <span className="block text-[10px] text-status-transit">
                              +{nf.format(item.incomingHealthyReams)} in
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2 text-right whitespace-nowrap text-muted-foreground">
                          {nf1.format(item.muDaily)}/d
                        </td>
                        <td className="px-3 py-2 text-right whitespace-nowrap text-muted-foreground">
                          {nf.format(item.reorderPoint)}
                        </td>
                        <td
                          className={cn(
                            'px-3 py-2 text-right font-semibold whitespace-nowrap',
                            item.daysOfCoverEffective < 4
                              ? 'text-status-missing'
                              : item.daysOfCoverEffective < 7
                                ? 'text-status-delayed'
                                : 'text-foreground',
                          )}
                        >
                          {nf1.format(item.daysOfCoverEffective)}d
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap">
                          {impact ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation()
                                onTrackShipment(impact.shipmentId)
                              }}
                              title={`Open ${impact.orderNumber} on Live Matrix map`}
                              className={cn(
                                'inline-flex cursor-pointer items-center gap-1 rounded-[2px] border px-1.5 py-0.5 text-[10px] font-semibold transition-colors hover:bg-background',
                                impact.status === 'MISSING'
                                  ? 'border-status-missing/40 bg-status-missing/[0.08] text-status-missing'
                                  : 'border-status-delayed/40 bg-status-delayed/[0.08] text-status-delayed',
                              )}
                            >
                              {impact.orderNumber}{' '}
                              {impact.status === 'MISSING'
                                ? 'Missing'
                                : 'Delayed'}
                            </button>
                          ) : (
                            <span className="text-[11px] text-muted-foreground">
                              {'—'}
                            </span>
                          )}
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>
        </Panel>

        {/* Right: 14-Day SVG Chart + AI Dispatch Brief + Restock Queue */}
        <div className="flex flex-col gap-4">
          <ForecastChartPanel item={selectedItem} />

          {/* Local AI Dispatch Brief */}
          <Panel
            title="Dispatch Brief"
            className="h-auto min-h-fit shrink-0"
            bodyClassName="h-auto"
            aside={
              <div className="flex items-center gap-2.5">
                <span className="inline-flex items-center gap-1.5 font-sans text-[10px] font-medium text-muted-foreground">
                  <StatusDot
                    className={
                      llmStatus.online
                        ? 'bg-status-delivered'
                        : 'bg-status-dispatched'
                    }
                  />
                  {llmStatus.online
                    ? `Local AI Ready · ${llmStatus.activeModel ?? 'qwen2.5-3b-instruct'}`
                    : 'Rule Fallback Ready'}
                </span>
                <button
                  type="button"
                  disabled={briefLoading || !dashboard}
                  onClick={() => void inventoryCmd.generateBrief(selectedItem?.id)}
                  className="inline-flex h-6 cursor-pointer select-none items-center rounded-sm border border-border bg-background px-2 font-sans text-[11px] font-medium text-foreground transition-colors hover:bg-surface disabled:opacity-50"
                >
                  {briefLoading ? 'Generating...' : 'Generate AI Brief'}
                </button>
              </div>
            }
          >
            {brief ? (
              <div className="flex flex-col gap-2.5 px-4 py-3.5 font-sans text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-muted-foreground tabular-nums">
                  <span className="font-semibold tracking-[0.03em] uppercase text-foreground">
                    {brief.source === 'local-llm'
                      ? `Local AI · ${brief.model} · ${brief.latencyMs}ms`
                      : `Rule Fallback · ${brief.latencyMs}ms`}
                  </span>
                  <span>{formatClock(brief.generatedAt)}</span>
                </div>
                <p className="text-xs leading-snug font-semibold text-foreground">
                  {brief.brief.headline}
                </p>
                <ul className="flex flex-col gap-1.5 pl-4 text-[11px] text-foreground">
                  {brief.brief.priorities.map((line, idx) => (
                    <li key={idx} className="list-disc leading-relaxed">
                      {line}
                    </li>
                  ))}
                </ul>
                <p className="border-t border-hairline pt-2.5 text-[11px] leading-relaxed text-muted-foreground">
                  {brief.brief.sustainabilityNote}
                </p>
              </div>
            ) : (
              <div className="px-4 py-3.5 font-sans text-[11px] leading-relaxed text-muted-foreground">
                Click <span className="font-medium text-foreground">Generate AI Brief</span> to synthesize a live operational action plan from {llmStatus.online ? 'the local Qwen2.5 GPU engine' : 'deterministic inventory rules'}.
              </div>
            )}
          </Panel>

          {/* Restock Recommendations Queue */}
          <Panel
            title="Restock Recommendations Queue"
            aside={
              <span className="font-sans text-[10px] font-medium tabular-nums text-muted-foreground">
                {recommendations.length} PENDING
              </span>
            }
            className="h-auto min-h-fit shrink-0"
            bodyClassName="h-auto"
          >
            {queueError && (
              <div
                role="alert"
                className="border-b border-status-missing/30 bg-status-missing/[0.07] px-4 py-2 font-sans text-[11px] text-status-missing"
              >
                {queueError}
              </div>
            )}

            {dispatchedNotice && (
              <div
                role="status"
                className="flex flex-wrap items-center justify-between gap-2 border-b border-status-delivered/30 bg-status-delivered/[0.07] px-4 py-2 font-sans text-[11px] tabular-nums"
              >
                <span className="text-foreground">
                  <span className="font-semibold text-status-delivered">
                    Dispatched {dispatchedNotice.shipmentNumber}
                  </span>{' '}
                  ({dispatchedNotice.orderNumber}) — {nf.format(dispatchedNotice.reams)} reams{' '}
                  {dispatchedNotice.productName} to {dispatchedNotice.hubName}
                </span>
                <button
                  type="button"
                  onClick={() => onTrackShipment(dispatchedNotice.shipmentId)}
                  className="cursor-pointer font-semibold text-signal-hover hover:underline"
                >
                  Track on Map
                </button>
              </div>
            )}

            {recommendations.length === 0 ? (
              <div className="px-4 py-6 text-center font-sans text-xs text-muted-foreground">
                No pending restock dispatches needed for the current forecast.
              </div>
            ) : (
              <ul className="divide-y divide-hairline">
                {recommendations.map((rec) => {
                  const forecastItem = items.find(
                    (i) => i.id === rec.inventoryItemId,
                  )
                  const health: InventoryHealth =
                    forecastItem?.health ?? 'AT_RISK'
                  const meta = HEALTH_META[health]
                  const draftValue =
                    reamDrafts[rec.inventoryItemId] ??
                    String(rec.recommendedReams)
                  const busy = busyOrderId === rec.inventoryItemId

                  return (
                    <li
                      key={rec.inventoryItemId}
                      className="flex flex-col gap-2 px-4 py-3 font-sans"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <StatusDot className={meta.dot} />
                          <span className="text-xs font-semibold text-foreground">
                            {rec.productName}
                          </span>
                          <span className="text-[11px] text-muted-foreground">
                            {'·'} {rec.sourceHubName} {'->'} {rec.hubName}
                          </span>
                        </div>
                        <span className="text-[11px] font-medium tabular-nums text-muted-foreground">
                          Est. {nf1.format(forecastItem?.estimatedCo2Kg ?? 0)} kg CO2e
                        </span>
                      </div>

                      <p className="text-[11px] text-muted-foreground tabular-nums">
                        {rec.reason}
                      </p>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                        <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                          <span>Reams</span>
                          <input
                            type="number"
                            min={1}
                            max={5000}
                            value={draftValue}
                            onChange={(e) =>
                              setReamDrafts((prev) => ({
                                ...prev,
                                [rec.inventoryItemId]: e.target.value,
                              }))
                            }
                            aria-label={`Restock reams for ${rec.hubName} ${rec.productName}`}
                            className="h-7 w-24 rounded-sm border border-border bg-background px-2 font-sans text-xs font-medium tabular-nums text-foreground outline-none focus:border-foreground/50"
                          />
                        </label>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={!canDispatch || busy}
                            title={
                              canDispatch
                                ? `Approve and dispatch ${rec.orderNumber}`
                                : 'Read-only role cannot dispatch shipments'
                            }
                            onClick={() =>
                              void handleApprove(
                                rec.inventoryItemId,
                                rec.orderNumber,
                                rec.recommendedReams,
                              )
                            }
                            className="inline-flex h-7 cursor-pointer select-none items-center rounded-sm bg-signal px-2.5 font-sans text-[11px] font-medium text-signal-foreground transition-colors hover:bg-signal-hover disabled:cursor-not-allowed disabled:opacity-45"
                          >
                            {busy ? 'Dispatching...' : 'Approve & Dispatch'}
                          </button>
                          <button
                            type="button"
                            disabled={!canDispatch || busy}
                            onClick={() =>
                              void handleDismiss(
                                rec.inventoryItemId,
                                rec.orderNumber,
                              )
                            }
                            className="inline-flex h-7 cursor-pointer select-none items-center rounded-sm border border-border bg-background px-2.5 font-sans text-[11px] font-medium text-muted-foreground transition-colors hover:text-foreground disabled:cursor-not-allowed disabled:opacity-45"
                          >
                            Dismiss
                          </button>
                        </div>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </Panel>
        </div>
      </div>
    </div>
  )
}

function PredictorKpiCell({
  label,
  value,
  unit,
  detail,
  alert = false,
}: {
  label: string
  value: string
  unit?: string
  detail: string
  alert?: boolean
}) {
  return (
    <div className="flex min-w-0 flex-col justify-between bg-background px-4 py-3 lg:px-6">
      <span className="text-[11px] font-medium tracking-[0.04em] text-muted-foreground uppercase">
        {label}
      </span>
      <div
        className={cn(
          'mt-1 flex items-baseline gap-1.5 font-sans text-xl font-semibold tabular-nums',
          alert ? 'text-status-missing' : 'text-foreground',
        )}
      >
        {value}
        {unit && (
          <span className="text-xs font-normal text-muted-foreground">
            {unit}
          </span>
        )}
      </div>
      <span
        className={cn(
          'mt-1 font-sans text-xs tabular-nums',
          alert ? 'text-status-missing' : 'text-muted-foreground',
        )}
      >
        {detail}
      </span>
    </div>
  )
}

function ForecastChartPanel({ item }: { item: InventoryForecastItem | null }) {
  const [hoverDay, setHoverDay] = useState<number | null>(null)

  if (!item) {
    return (
      <Panel title="14-Day Stock Projection">
        <div className="flex h-52 items-center justify-center px-4 text-xs text-muted-foreground">
          Select a hub SKU row to view its 14-day projection curve.
        </div>
      </Panel>
    )
  }

  const width = 640
  const height = 216
  const padL = 48
  const padR = 16
  const padT = 16
  const padB = 28
  const plotW = width - padL - padR
  const plotH = height - padT - padB

  const maxYRaw = Math.max(
    item.reorderPoint * 1.2,
    item.onHandReams,
    ...item.projection.map((p) =>
      Math.max(p.projectedReams, p.withRestockReams),
    ),
    400,
  )
  const maxY = Math.ceil(maxYRaw / 500) * 500

  const xFor = (dayIdx: number) => padL + (dayIdx / 14) * plotW
  const yFor = (reams: number) =>
    padT + plotH - (Math.max(0, Math.min(maxY, reams)) / maxY) * plotH

  const currentLine = item.projection
    .map(
      (p, idx) =>
        `${idx === 0 ? 'M' : 'L'}${xFor(p.dayOffset).toFixed(1)},${yFor(p.projectedReams).toFixed(1)}`,
    )
    .join(' ')

  const restockLine = item.projection
    .map(
      (p, idx) =>
        `${idx === 0 ? 'M' : 'L'}${xFor(p.dayOffset).toFixed(1)},${yFor(p.withRestockReams).toFixed(1)}`,
    )
    .join(' ')

  const ropY = yFor(item.reorderPoint)
  const stockoutPoint =
    item.stockoutDay !== null && item.stockoutDay <= 14
      ? item.projection.find((p) => p.dayOffset === item.stockoutDay) ?? null
      : null

  const activeDay = hoverDay ?? (stockoutPoint ? stockoutPoint.dayOffset : 7)
  const hoveredPoint =
    item.projection.find((p) => p.dayOffset === activeDay) ?? item.projection[0]

  const yTicks = [0, Math.round(maxY / 2), maxY]

  return (
    <Panel
      className="h-auto min-h-fit shrink-0"
      bodyClassName="h-auto"
      title={
        <span className="font-sans text-[11px] font-semibold tracking-[0.02em] normal-case text-foreground">
          {item.hubName} {'·'} {item.productName}
        </span>
      }
      aside={
        hoveredPoint && (
          <span className="font-sans text-[11px] tabular-nums text-muted-foreground">
            {hoveredPoint.dayOffset === 0
              ? 'Today'
              : `Day ${hoveredPoint.dayOffset}`}
            {' · Current: '}
            <span className="font-semibold text-foreground">
              {nf.format(hoveredPoint.projectedReams)}
            </span>
            {item.recommendedOrderReams > 0 && (
              <>
                {' · With Restock: '}
                <span className="font-semibold text-signal">
                  {nf.format(hoveredPoint.withRestockReams)}
                </span>
              </>
            )}
          </span>
        )
      }
    >
      <div className="flex flex-col gap-2 px-3 py-2.5">
        <div className="flex flex-wrap items-center gap-4 px-1 font-sans text-[10px] text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-3.5 bg-foreground" />
            Projected Stock
          </span>
          {item.recommendedOrderReams > 0 && (
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-0.5 w-3.5 border-t-2 border-dashed border-signal" />
              With Restock
            </span>
          )}
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-3.5 border-t border-dashed border-status-delayed" />
            ROP ({nf.format(item.reorderPoint)})
          </span>
          {stockoutPoint && (
            <span className="inline-flex items-center gap-1.5 text-status-missing">
              <span className="inline-block size-2 rounded-full bg-status-missing" />
              Stockout Day {stockoutPoint.dayOffset}
            </span>
          )}
        </div>

        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={`14-day projection chart for ${item.hubName} ${item.productName}`}
          className="h-auto w-full select-none"
          onMouseLeave={() => setHoverDay(null)}
        >
          {/* Horizontal gridlines & Y ticks */}
          {yTicks.map((tick) => {
            const y = yFor(tick)
            return (
              <g key={tick}>
                <line
                  x1={padL}
                  y1={y}
                  x2={width - padR}
                  y2={y}
                  stroke="#e7e7e3"
                  strokeWidth={1}
                />
                <text
                  x={padL - 6}
                  y={y + 3}
                  textAnchor="end"
                  fontSize="10"
                  fill="#66666b"
                >
                  {nf.format(tick)}
                </text>
              </g>
            )
          })}

          {/* X-axis baseline & labels */}
          {item.projection
            .filter((p) => p.dayOffset % 2 === 0)
            .map((p) => {
              const x = xFor(p.dayOffset)
              return (
                <text
                  key={p.dayOffset}
                  x={x}
                  y={height - 8}
                  textAnchor="middle"
                  fontSize="10"
                  fill="#66666b"
                >
                  {p.dayOffset === 0 ? 'Today' : `D${p.dayOffset}`}
                </text>
              )
            })}

          {/* Reorder Point dashed line */}
          <line
            x1={padL}
            y1={ropY}
            x2={width - padR}
            y2={ropY}
            stroke="#b4761b"
            strokeWidth={1.25}
            strokeDasharray="4 3"
          />

          {/* With Recommended Restock dashed Signal Orange curve */}
          {item.recommendedOrderReams > 0 && (
            <path
              d={restockLine}
              fill="none"
              stroke="#ea580c"
              strokeWidth={2}
              strokeDasharray="5 3"
            />
          )}

          {/* Projected Current Stock solid line */}
          <path
            d={currentLine}
            fill="none"
            stroke="#141416"
            strokeWidth={2}
          />

          {/* Active hover vertical crosshair & dots */}
          {hoveredPoint && (
            <g>
              <line
                x1={xFor(hoveredPoint.dayOffset)}
                y1={padT}
                x2={xFor(hoveredPoint.dayOffset)}
                y2={padT + plotH}
                stroke="#d4d4cf"
                strokeWidth={1}
              />
              <circle
                cx={xFor(hoveredPoint.dayOffset)}
                cy={yFor(hoveredPoint.projectedReams)}
                r={3.5}
                fill="#141416"
              />
              {item.recommendedOrderReams > 0 && (
                <circle
                  cx={xFor(hoveredPoint.dayOffset)}
                  cy={yFor(hoveredPoint.withRestockReams)}
                  r={3.5}
                  fill="#ea580c"
                />
              )}
            </g>
          )}

          {/* Stockout marker dot */}
          {stockoutPoint && (
            <circle
              cx={xFor(stockoutPoint.dayOffset)}
              cy={yFor(stockoutPoint.projectedReams)}
              r={4.5}
              fill="#a8212b"
              stroke="#f8f8f7"
              strokeWidth={1.5}
            />
          )}

          {/* Interactive hover columns */}
          {item.projection.map((p) => {
            const stepW = plotW / 14
            const x = xFor(p.dayOffset) - stepW / 2
            return (
              <rect
                key={p.dayOffset}
                x={Math.max(padL, x)}
                y={padT}
                width={stepW}
                height={plotH}
                fill="transparent"
                onMouseEnter={() => setHoverDay(p.dayOffset)}
              />
            )
          })}
        </svg>

        <div className="border-t border-hairline pt-2 font-sans text-[11px] tabular-nums text-muted-foreground">
          Burn: <span className="font-medium text-foreground">{nf1.format(item.muDaily)}/day</span>
          {' · '}Volatility (<span aria-hidden="true">σ</span>):{' '}
          <span className="font-medium text-foreground">{nf1.format(item.sigmaDaily)}</span>
          {' · '}Lead Time:{' '}
          <span className="font-medium text-foreground">{item.reorderLeadTimeDays}d</span>
          {' · '}Safety Stock:{' '}
          <span className="font-medium text-foreground">{nf.format(item.safetyStock)}</span>
          {' · '}ROP:{' '}
          <span className="font-medium text-foreground">{nf.format(item.reorderPoint)}</span>
        </div>
      </div>
    </Panel>
  )
}

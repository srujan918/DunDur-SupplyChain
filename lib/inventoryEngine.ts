import {
  createInitialDemandHistory,
  createInitialInventory,
  createInitialRestockOrders,
  createInitialSimulationState,
} from '@/lib/inventorySeed'
import {
  formatShipmentNumber,
  getHubLabel,
  getProductLabel,
  getStatusLabel,
  getSupplierLabel,
} from '@/lib/labels'
import { getRouteDistanceKm } from '@/lib/routes'
import { createShipment } from '@/lib/shipmentEngine'
import { BRANCHES, CARRIERS, WAREHOUSES, estimateCo2Kg } from '@/lib/shipments/reference'
import type {
  DemandDay,
  InventoryItem,
  RestockOrder,
  Shipment,
  ShipmentEvent,
  ShipmentStatus,
  SimulationState,
  StoreState,
} from '@/lib/shipments/types'

export type InventoryHealth = 'CRITICAL' | 'AT_RISK' | 'HEALTHY'

export const TARGET_SERVICE_LEVEL = 0.95
export const SERVICE_Z_SCORE = 1.65
export const FORECAST_HORIZON_DAYS = 14
export const RESTOCK_TARGET_DAYS = 12
export const MAX_SIMULATION_SURGE = 50

export interface ForecastProjectionDay {
  dayOffset: number
  label: string
  projectedReams: number
  withRestockReams: number
}

export interface ImpactedShipmentInfo {
  shipmentId: string
  orderNumber: string
  status: ShipmentStatus
  reams: number
  checkpoint: string
  reason: string
}

export interface InventoryForecastItem extends InventoryItem {
  health: InventoryHealth
  muDaily: number
  sigmaDaily: number
  safetyStock: number
  reorderPoint: number
  incomingHealthyReams: number
  disruptedReams: number
  effectiveStock: number
  daysOfCoverOnHand: number
  daysOfCoverEffective: number
  stockoutDay: number | null
  recommendedOrderReams: number
  sourceHubId: string
  sourceHubName: string
  estimatedCo2Kg: number
  reason: string
  impactedByShipments: ImpactedShipmentInfo[]
  projection: ForecastProjectionDay[]
}

export interface InventoryKpis {
  totalItems: number
  criticalCount: number
  atRiskCount: number
  healthyCount: number
  stockoutsUnder7Days: number
  totalRecommendedReams: number
  recycledRecommendedSharePct: number
  avgDaysOfCover: number
}

export interface InventoryDashboardPayload {
  simulation: SimulationState
  kpis: InventoryKpis
  items: InventoryForecastItem[]
  recommendations: RestockOrder[]
  recentOrders: RestockOrder[]
  serviceLevelTarget: number
  zScore: number
}

function round1(value: number): number {
  return Math.round(value * 10) / 10
}

function deterministicSeedHash(key: string): number {
  let hash = 2166136261
  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

function addDaysIsoDate(anchorYmd: string, deltaDays: number): string {
  const baseMs = Date.parse(`${anchorYmd}T00:00:00.000Z`)
  if (!Number.isFinite(baseMs)) return anchorYmd
  return new Date(baseMs + deltaDays * 86_400_000).toISOString().slice(0, 10)
}

function selectSourceHub(
  item: InventoryItem,
  inventory: InventoryItem[],
): { id: string; name: string } {
  const upstreamMatches = inventory
    .filter(
      (candidate) =>
        candidate.hubId !== item.hubId &&
        candidate.hubId.startsWith('WH-') &&
        candidate.sku === item.sku,
    )
    .sort((a, b) => b.onHandReams - a.onHandReams)

  if (upstreamMatches.length > 0) {
    return {
      id: upstreamMatches[0].hubId,
      name: getHubLabel(upstreamMatches[0].hubId),
    }
  }

  const fallbackWh =
    WAREHOUSES.find((w) => w.id !== item.hubId) ?? WAREHOUSES[0]
  return {
    id: fallbackWh.id,
    name: getHubLabel(fallbackWh.id),
  }
}

function roundUpToHundred(value: number): number {
  if (value <= 0) return 0
  return Math.ceil(value / 100) * 100
}

function computeDemandStats(
  item: InventoryItem,
  demandHistory: DemandDay[],
  surgePercent: number,
): { muDaily: number; sigmaDaily: number } {
  const rows = demandHistory
    .filter((d) => d.hubId === item.hubId && d.sku === item.sku)
    .sort((a, b) => a.date.localeCompare(b.date))

  const multiplier = Math.max(0.5, 1 + surgePercent / 100)
  if (rows.length === 0) {
    const fallbackMu = round1(120 * multiplier)
    return { muDaily: fallbackMu, sigmaDaily: round1(fallbackMu * 0.18) }
  }

  const values = rows.map((r) => r.consumedReams * multiplier)
  const mean = values.reduce((acc, v) => acc + v, 0) / values.length
  const variance =
    values.reduce((acc, v) => acc + (v - mean) * (v - mean), 0) /
    Math.max(1, values.length)
  const sigma = Math.sqrt(variance)

  return {
    muDaily: round1(mean),
    sigmaDaily: round1(Math.max(8, sigma)),
  }
}

function buildRestockReason(
  item: InventoryItem,
  health: InventoryHealth,
  daysOfCoverEffective: number,
  impacted: ImpactedShipmentInfo[],
  surgePercent: number,
): string {
  if (impacted.length > 0) {
    const first = impacted[0]
    return `${first.orderNumber} (${first.reams.toLocaleString()} reams) ${getStatusLabel(first.status)} at ${first.checkpoint}; ${daysOfCoverEffective}d cover left`
  }
  if (health === 'CRITICAL') {
    if (surgePercent > 0) {
      return `On-hand below ROP under +${surgePercent}% demand surge (${daysOfCoverEffective}d cover)`
    }
    return `Effective stock below ${item.reorderLeadTimeDays}d lead-time ROP (${daysOfCoverEffective}d cover)`
  }
  if (health === 'AT_RISK') {
    return `Cover at ${daysOfCoverEffective}d — approaching ${item.reorderLeadTimeDays}d lead-time safety threshold`
  }
  return `Healthy cover (${daysOfCoverEffective}d)`
}

export function forecastInventoryItem(
  item: InventoryItem,
  allInventory: InventoryItem[],
  demandHistory: DemandDay[],
  shipments: Shipment[],
  simulation: SimulationState,
): InventoryForecastItem {
  const { muDaily, sigmaDaily } = computeDemandStats(
    item,
    demandHistory,
    simulation.demandSurgePercent,
  )

  const leadTime = Math.max(1, item.reorderLeadTimeDays)
  const safetyStock = Math.round(SERVICE_Z_SCORE * sigmaDaily * Math.sqrt(leadTime))
  const reorderPoint = Math.round(muDaily * leadTime + safetyStock)

  const matchingShipments = shipments.filter(
    (s) => s.destinationBranchId === item.hubId && s.paperSku === item.sku,
  )

  const incomingHealthyReams = matchingShipments
    .filter((s) => s.status === 'DISPATCHED' || s.status === 'IN_TRANSIT')
    .reduce((sum, s) => sum + s.reams, 0)

  const impactedByShipments: ImpactedShipmentInfo[] = matchingShipments
    .filter((s) => s.status === 'DELAYED' || s.status === 'MISSING')
    .map((s) => ({
      shipmentId: s.id,
      orderNumber: formatShipmentNumber(s.id),
      status: s.status,
      reams: s.reams,
      checkpoint: s.checkpoint,
      reason: `${formatShipmentNumber(s.id)} ${getStatusLabel(s.status)} (${s.reams.toLocaleString()} reams)`,
    }))

  const disruptedReams = impactedByShipments.reduce((sum, s) => sum + s.reams, 0)
  const effectiveStock = Math.max(0, item.onHandReams + incomingHealthyReams)

  const daysOfCoverOnHand =
    muDaily > 0 ? round1(item.onHandReams / muDaily) : 99
  const daysOfCoverEffective =
    muDaily > 0 ? round1(effectiveStock / muDaily) : 99

  let health: InventoryHealth
  if (effectiveStock <= reorderPoint) {
    health = 'CRITICAL'
  } else if (
    effectiveStock <= Math.round(reorderPoint * 1.4) ||
    daysOfCoverEffective < 7 ||
    impactedByShipments.length > 0
  ) {
    health = 'AT_RISK'
  } else {
    health = 'HEALTHY'
  }

  const source = selectSourceHub(item, allInventory)
  const distanceKm = getRouteDistanceKm(source.id, item.hubId)

  let recommendedOrderReams = 0
  if (health !== 'HEALTHY') {
    const desiredTarget = Math.round(muDaily * (leadTime + RESTOCK_TARGET_DAYS))
    const rawNeeded = Math.max(300, desiredTarget - effectiveStock)
    const headroom = Math.max(0, item.maxCapacityReams - item.onHandReams)
    const rounded = roundUpToHundred(rawNeeded)
    recommendedOrderReams = Math.min(5000, Math.max(200, Math.min(rounded, Math.max(200, headroom))))
  }

  const estimatedCo2Kg =
    recommendedOrderReams > 0 ? estimateCo2Kg(recommendedOrderReams, distanceKm) : 0

  let stockoutDay: number | null = item.onHandReams <= 0 ? 0 : null
  const projection: ForecastProjectionDay[] = []
  for (let d = 0; d <= FORECAST_HORIZON_DAYS; d++) {
    const burned = d * muDaily
    const projectedReams = Math.max(0, Math.round(item.onHandReams - burned))
    if (stockoutDay === null && projectedReams <= 0) {
      stockoutDay = d
    }
    const restockAdded =
      recommendedOrderReams > 0 && d >= leadTime ? recommendedOrderReams : 0
    const withRestockReams = Math.max(
      0,
      Math.min(
        item.maxCapacityReams,
        Math.round(item.onHandReams - burned + restockAdded),
      ),
    )
    projection.push({
      dayOffset: d,
      label: d === 0 ? 'Today' : `D${d}`,
      projectedReams,
      withRestockReams,
    })
  }

  const reason = buildRestockReason(
    item,
    health,
    daysOfCoverEffective,
    impactedByShipments,
    simulation.demandSurgePercent,
  )

  return {
    ...item,
    hubName: getHubLabel(item.hubId),
    productName: getProductLabel(item.sku).name,
    supplierName: getSupplierLabel(item.defaultSupplierId),
    health,
    muDaily,
    sigmaDaily,
    safetyStock,
    reorderPoint,
    incomingHealthyReams,
    disruptedReams,
    effectiveStock,
    daysOfCoverOnHand,
    daysOfCoverEffective,
    stockoutDay,
    recommendedOrderReams,
    sourceHubId: source.id,
    sourceHubName: source.name,
    estimatedCo2Kg,
    reason,
    impactedByShipments,
    projection,
  }
}

function nextRestockOrderNumber(existing: RestockOrder[], seqOffset: number): string {
  const maxNum = existing.reduce((max, o) => {
    const m = /^RST-(\d+)$/i.exec(o.orderNumber)
    return m ? Math.max(max, Number.parseInt(m[1], 10)) : max
  }, 200)
  return `RST-${maxNum + seqOffset}`
}

export function buildInventoryDashboard(state: StoreState): InventoryDashboardPayload {
  const inventory = state.inventory ?? createInitialInventory()
  const demandHistory = state.demandHistory ?? createInitialDemandHistory()
  const persistedOrders = state.restockOrders ?? createInitialRestockOrders()
  const simulation = state.simulation ?? createInitialSimulationState()

  const items = inventory.map((item) =>
    forecastInventoryItem(item, inventory, demandHistory, state.shipments, simulation),
  )

  const healthOrder: Record<InventoryHealth, number> = {
    CRITICAL: 0,
    AT_RISK: 1,
    HEALTHY: 2,
  }

  items.sort((a, b) => {
    const hDiff = healthOrder[a.health] - healthOrder[b.health]
    if (hDiff !== 0) return hDiff
    return a.daysOfCoverEffective - b.daysOfCoverEffective
  })

  const criticalCount = items.filter((i) => i.health === 'CRITICAL').length
  const atRiskCount = items.filter((i) => i.health === 'AT_RISK').length
  const healthyCount = items.filter((i) => i.health === 'HEALTHY').length
  const stockoutsUnder7Days = items.filter(
    (i) => i.stockoutDay !== null && i.stockoutDay <= 7,
  ).length

  const totalRecommendedReams = items.reduce(
    (sum, i) => sum + i.recommendedOrderReams,
    0,
  )
  const recycledRecommendedReams = items
    .filter((i) => i.isRecycled)
    .reduce((sum, i) => sum + i.recommendedOrderReams, 0)
  const recycledRecommendedSharePct =
    totalRecommendedReams > 0
      ? round1((recycledRecommendedReams / totalRecommendedReams) * 100)
      : 0

  const avgDaysOfCover =
    items.length > 0
      ? round1(
          items.reduce((sum, i) => sum + i.daysOfCoverEffective, 0) / items.length,
        )
      : 0

  // Build active queue of PENDING recommendations for CRITICAL / AT_RISK items
  // skipping items already covered by a DISMISSED or active APPROVED order.
  const latestOrderByItem = new Map<string, RestockOrder>()
  for (const ord of persistedOrders) {
    if (!latestOrderByItem.has(ord.inventoryItemId)) {
      latestOrderByItem.set(ord.inventoryItemId, ord)
    }
  }

  const recommendations: RestockOrder[] = []
  let seqOffset = 1

  for (const item of items) {
    if (item.health === 'HEALTHY' || item.recommendedOrderReams <= 0) continue

    const existing = latestOrderByItem.get(item.id)
    if (existing?.status === 'DISMISSED') continue
    if (existing?.status === 'APPROVED') {
      // If linked shipment is still active, no new pending duplicate needed
      const linked = existing.linkedShipmentId
        ? state.shipments.find((s) => s.id === existing.linkedShipmentId)
        : undefined
      if (linked && (linked.status === 'DISPATCHED' || linked.status === 'IN_TRANSIT')) {
        continue
      }
    }

    if (existing?.status === 'PENDING') {
      recommendations.push({
        ...existing,
        hubName: item.hubName,
        sourceHubId: item.sourceHubId,
        sourceHubName: item.sourceHubName,
        productName: item.productName,
        supplierName: item.supplierName,
        recommendedReams: item.recommendedOrderReams,
        approvedReams: item.recommendedOrderReams,
        reason: item.reason,
      })
      continue
    }

    recommendations.push({
      id: `REC-${item.id}`,
      orderNumber: nextRestockOrderNumber(persistedOrders, seqOffset++),
      inventoryItemId: item.id,
      hubId: item.hubId,
      hubName: item.hubName,
      sourceHubId: item.sourceHubId,
      sourceHubName: item.sourceHubName,
      sku: item.sku,
      productName: item.productName,
      supplierId: item.defaultSupplierId,
      supplierName: item.supplierName,
      recommendedReams: item.recommendedOrderReams,
      approvedReams: item.recommendedOrderReams,
      status: 'PENDING',
      reason: item.reason,
      createdAt: state.lastTickAt,
    })
  }

  const recentOrders = persistedOrders
    .filter((o) => o.status === 'APPROVED' || o.status === 'DISMISSED')
    .slice(0, 8)

  return {
    simulation,
    kpis: {
      totalItems: items.length,
      criticalCount,
      atRiskCount,
      healthyCount,
      stockoutsUnder7Days,
      totalRecommendedReams,
      recycledRecommendedSharePct,
      avgDaysOfCover,
    },
    items,
    recommendations,
    recentOrders,
    serviceLevelTarget: TARGET_SERVICE_LEVEL,
    zScore: SERVICE_Z_SCORE,
  }
}

export function setDemandSurge(
  state: StoreState,
  surgePercent: number,
  nowMs: number = Date.now(),
): { ok: true; state: StoreState } | { ok: false; errors: string[] } {
  if (
    !Number.isFinite(surgePercent) ||
    surgePercent < 0 ||
    surgePercent > MAX_SIMULATION_SURGE
  ) {
    return {
      ok: false,
      errors: [`Demand surge must be between 0% and +${MAX_SIMULATION_SURGE}%.`],
    }
  }

  const currentSim = state.simulation ?? createInitialSimulationState()
  const rounded = Math.round(surgePercent)
  const iso = new Date(nowMs).toISOString()

  const event: ShipmentEvent = {
    id: `EV-${nowMs.toString(36)}-sim-${state.events.length + 1}`,
    ts: iso,
    shipmentId: null,
    type: 'SYSTEM',
    message:
      rounded === 0
        ? 'Demand surge simulation reset to baseline (0%)'
        : `Demand surge scenario applied: +${rounded}% daily burn`,
  }

  return {
    ok: true,
    state: {
      ...state,
      simulation: {
        ...currentSim,
        demandSurgePercent: rounded,
        lastSimulatedAt: iso,
      },
      events: [event, ...state.events].slice(0, 500),
    },
  }
}

export function advanceSimulatedDay(
  state: StoreState,
  nowMs: number = Date.now(),
): StoreState {
  const inventory = state.inventory ?? createInitialInventory()
  const demandHistory = state.demandHistory ?? createInitialDemandHistory()
  const sim = state.simulation ?? createInitialSimulationState()
  const iso = new Date(nowMs).toISOString()

  const nextDayOffset = sim.simulatedDayOffset + 1
  const lastDate =
    demandHistory.reduce(
      (max, d) => (d.date > max ? d.date : max),
      '2026-12-17',
    ) || '2026-12-17'
  const nextDate = addDaysIsoDate(lastDate, 1)

  const addedDemand: DemandDay[] = []
  const nextInventory = inventory.map((item) => {
    const { muDaily } = computeDemandStats(
      item,
      demandHistory,
      sim.demandSurgePercent,
    )
    const jitterFactor =
      0.94 + (deterministicSeedHash(`${item.id}:${nextDayOffset}`) % 13) * 0.01
    const burned = Math.max(10, Math.round(muDaily * jitterFactor))

    addedDemand.push({
      date: nextDate,
      hubId: item.hubId,
      sku: item.sku,
      consumedReams: burned,
    })

    return {
      ...item,
      onHandReams: Math.max(0, item.onHandReams - burned),
      updatedAt: iso,
    }
  })

  // Trim oldest entries per series so history remains compact (~30-45 days)
  const updatedDemand = [...demandHistory, ...addedDemand].slice(-600)

  const event: ShipmentEvent = {
    id: `EV-${nowMs.toString(36)}-day-${nextDayOffset}`,
    ts: iso,
    shipmentId: null,
    type: 'SYSTEM',
    message: `Forecast simulated +1 day (Day +${nextDayOffset}, surge +${sim.demandSurgePercent}%)`,
  }

  return {
    ...state,
    inventory: nextInventory,
    demandHistory: updatedDemand,
    simulation: {
      ...sim,
      simulatedDayOffset: nextDayOffset,
      lastSimulatedAt: iso,
    },
    events: [event, ...state.events].slice(0, 500),
  }
}

export function resetForecastSimulation(
  state: StoreState,
  nowMs: number = Date.now(),
): StoreState {
  const iso = new Date(nowMs).toISOString()
  const event: ShipmentEvent = {
    id: `EV-${nowMs.toString(36)}-rsim-${state.events.length + 1}`,
    ts: iso,
    shipmentId: null,
    type: 'SYSTEM',
    message: 'Inventory forecast & demand simulation reset to Day 0 baseline',
  }

  return {
    ...state,
    inventory: createInitialInventory(),
    demandHistory: createInitialDemandHistory(),
    restockOrders: createInitialRestockOrders(),
    simulation: createInitialSimulationState(),
    events: [event, ...state.events].slice(0, 500),
  }
}

export interface RestockApproveResult {
  ok: true
  state: StoreState
  order: RestockOrder
  shipment: Shipment
}

export interface RestockDismissResult {
  ok: true
  state: StoreState
  order: RestockOrder
}

export function approveRestockDispatch(
  state: StoreState,
  input: {
    inventoryItemId: string
    reams: number
    orderNumber?: string
  },
  nowMs: number = Date.now(),
):
  | RestockApproveResult
  | { ok: false; errors: string[] } {
  const inventory = state.inventory ?? createInitialInventory()
  const demandHistory = state.demandHistory ?? createInitialDemandHistory()
  const persistedOrders = state.restockOrders ?? createInitialRestockOrders()
  const simulation = state.simulation ?? createInitialSimulationState()

  const item = inventory.find((i) => i.id === input.inventoryItemId)
  if (!item) {
    return { ok: false, errors: [`Inventory item ${input.inventoryItemId} not found.`] }
  }

  const reams = Number(input.reams)
  if (!Number.isFinite(reams) || !Number.isInteger(reams) || reams < 1 || reams > 5000) {
    return {
      ok: false,
      errors: ['Restock quantity must be a whole number between 1 and 5,000 reams.'],
    }
  }

  const forecast = forecastInventoryItem(
    item,
    inventory,
    demandHistory,
    state.shipments,
    simulation,
  )

  if (!BRANCHES.some((b) => b.id === item.hubId)) {
    return {
      ok: false,
      errors: [
        `${item.hubName} is a central warehouse hub; select a regional branch corridor to dispatch a truck shipment.`,
      ],
    }
  }

  const carrierIdx = deterministicSeedHash(item.id) % CARRIERS.length
  const dispatchRes = createShipment(
    state,
    {
      paperSku: item.sku,
      reams,
      originWarehouseId: forecast.sourceHubId,
      destinationBranchId: item.hubId,
      supplierId: item.defaultSupplierId,
      carrier: CARRIERS[carrierIdx] ?? CARRIERS[0],
      priority: forecast.health === 'CRITICAL' ? 'CRITICAL' : 'EXPEDITED',
      distanceKm: '',
    },
    nowMs,
  )

  if (!dispatchRes.ok || !dispatchRes.shipment) {
    return {
      ok: false,
      errors: dispatchRes.ok ? ['Unable to dispatch restock load.'] : dispatchRes.errors,
    }
  }

  const iso = new Date(nowMs).toISOString()
  const orderNum =
    input.orderNumber?.trim() || nextRestockOrderNumber(persistedOrders, 1)

  const order: RestockOrder = {
    id: `ORD-${nowMs.toString(36)}-${item.id}`,
    orderNumber: orderNum,
    inventoryItemId: item.id,
    hubId: item.hubId,
    hubName: item.hubName,
    sourceHubId: forecast.sourceHubId,
    sourceHubName: forecast.sourceHubName,
    sku: item.sku,
    productName: forecast.productName,
    supplierId: item.defaultSupplierId,
    supplierName: forecast.supplierName,
    recommendedReams: forecast.recommendedOrderReams || reams,
    approvedReams: reams,
    status: 'APPROVED',
    reason: forecast.reason,
    linkedShipmentId: dispatchRes.shipment.id,
    createdAt: iso,
    resolvedAt: iso,
  }

  const updatedOrders = [
    order,
    ...persistedOrders.filter((o) => o.inventoryItemId !== item.id || o.status !== 'PENDING'),
  ].slice(0, 100)

  return {
    ok: true,
    state: {
      ...dispatchRes.state,
      restockOrders: updatedOrders,
    },
    order,
    shipment: dispatchRes.shipment,
  }
}

export function dismissRestockRecommendation(
  state: StoreState,
  input: {
    inventoryItemId: string
    orderNumber?: string
  },
  nowMs: number = Date.now(),
): RestockDismissResult | { ok: false; errors: string[] } {
  const inventory = state.inventory ?? createInitialInventory()
  const demandHistory = state.demandHistory ?? createInitialDemandHistory()
  const persistedOrders = state.restockOrders ?? createInitialRestockOrders()
  const simulation = state.simulation ?? createInitialSimulationState()

  const item = inventory.find((i) => i.id === input.inventoryItemId)
  if (!item) {
    return { ok: false, errors: [`Inventory item ${input.inventoryItemId} not found.`] }
  }

  const forecast = forecastInventoryItem(
    item,
    inventory,
    demandHistory,
    state.shipments,
    simulation,
  )

  const iso = new Date(nowMs).toISOString()
  const orderNum =
    input.orderNumber?.trim() || nextRestockOrderNumber(persistedOrders, 1)

  const order: RestockOrder = {
    id: `ORD-${nowMs.toString(36)}-${item.id}`,
    orderNumber: orderNum,
    inventoryItemId: item.id,
    hubId: item.hubId,
    hubName: item.hubName,
    sourceHubId: forecast.sourceHubId,
    sourceHubName: forecast.sourceHubName,
    sku: item.sku,
    productName: forecast.productName,
    supplierId: item.defaultSupplierId,
    supplierName: forecast.supplierName,
    recommendedReams: forecast.recommendedOrderReams,
    approvedReams: 0,
    status: 'DISMISSED',
    reason: forecast.reason,
    createdAt: iso,
    resolvedAt: iso,
  }

  const event: ShipmentEvent = {
    id: `EV-${nowMs.toString(36)}-dism-${state.events.length + 1}`,
    ts: iso,
    shipmentId: null,
    type: 'SYSTEM',
    message: `Restock recommendation ${order.orderNumber} dismissed for ${item.hubName} (${forecast.productName})`,
  }

  const updatedOrders = [
    order,
    ...persistedOrders.filter((o) => o.inventoryItemId !== item.id || o.status !== 'PENDING'),
  ].slice(0, 100)

  return {
    ok: true,
    order,
    state: {
      ...state,
      restockOrders: updatedOrders,
      events: [event, ...state.events].slice(0, 500),
    },
  }
}

export function buildRuleFallbackBrief(
  dashboard: InventoryDashboardPayload,
  focusItemId?: string,
): {
  headline: string
  priorities: [string, string, string]
  sustainabilityNote: string
} {
  const focus = focusItemId
    ? dashboard.items.find((i) => i.id === focusItemId)
    : undefined
  const urgent = [
    ...(focus ? [focus] : []),
    ...dashboard.items.filter(
      (i) => i.id !== focus?.id && (i.health === 'CRITICAL' || i.health === 'AT_RISK'),
    ),
  ]

  const top1 = urgent[0] ?? dashboard.items[0]
  const top2 = urgent[1] ?? dashboard.items[1]
  const top3 = urgent[2] ?? dashboard.items[2]

  const criticalCount = dashboard.kpis.criticalCount
  const surgeSuffix =
    dashboard.simulation.demandSurgePercent > 0
      ? ` under +${dashboard.simulation.demandSurgePercent}% surge`
      : ''

  const headline =
    criticalCount > 0 && top1
      ? `${criticalCount} critical stock alert${criticalCount > 1 ? 's' : ''}${surgeSuffix}: prioritize ${top1.hubName} (${top1.productName})`
      : `Fleet inventory stable across ${dashboard.kpis.totalItems} hub SKUs${surgeSuffix}`

  const formatPriority = (item: InventoryForecastItem | undefined, fallback: string): string => {
    if (!item) return fallback
    const action =
      item.recommendedOrderReams > 0
        ? `dispatch ${item.recommendedOrderReams.toLocaleString()} reams from ${item.sourceHubName}`
        : `monitor ${item.daysOfCoverEffective}d cover`
    const impact = item.impactedByShipments[0]
      ? ` (${item.impactedByShipments[0].orderNumber} ${getStatusLabel(item.impactedByShipments[0].status)})`
      : ` (${item.daysOfCoverEffective}d cover, ROP ${item.reorderPoint.toLocaleString()})`
    return `${item.hubName} — ${item.productName}: ${action}${impact}.`
  }

  const recycledItems = dashboard.items.filter((i) => i.isRecycled && i.recommendedOrderReams > 0)
  const recycledNote =
    recycledItems.length > 0
      ? `Recycled stock alert: ${recycledItems.map((r) => `${r.hubName} (${r.recommendedOrderReams.toLocaleString()} reams)`).join(', ')} accounts for ${dashboard.kpis.recycledRecommendedSharePct}% of pending restock volume.`
      : `Recycled A4 paper reserves are balanced (${dashboard.kpis.recycledRecommendedSharePct}% of queued reams); consolidate linehaul loads to minimize CO2e.`

  return {
    headline,
    priorities: [
      formatPriority(top1, 'All critical corridors covered.'),
      formatPriority(top2, 'Monitor secondary regional branches for demand variance.'),
      formatPriority(top3, 'Verify upstream hub buffer capacity before evening dispatch.'),
    ],
    sustainabilityNote: recycledNote,
  }
}

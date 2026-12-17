import {
  createInitialDemandHistory,
  createInitialInventory,
  createInitialRestockOrders,
  createInitialSimulationState,
} from '@/lib/inventorySeed'
import { getHubLabel, getProductLabel, getStatusLabel } from '@/lib/labels'
import {
  getCheckpointForProgress,
  getRouteDistanceKm,
  interpolateRoutePosition,
} from '@/lib/routes'
import {
  BRANCHES,
  PAPER_SKUS,
  SUPPLIERS,
  WAREHOUSES,
  estimateCo2Kg,
  lookup,
} from '@/lib/shipments/reference'
import {
  SHIPMENT_STATUSES,
  type DispatchInput,
  type MutationResult,
  type Priority,
  type Shipment,
  type ShipmentEvent,
  type ShipmentEventType,
  type ShipmentStatus,
  type StoreState,
} from '@/lib/shipments/types'

const MAX_EVENTS_LOG = 500
const DELAY_PENALTY_H = 3
const MIN = 60_000

const PRIORITY_SPEED_KMH: Record<Priority, number> = {
  STANDARD: 62,
  EXPEDITED: 70,
  CRITICAL: 78,
}

const VALID_STATUSES = new Set<ShipmentStatus>(SHIPMENT_STATUSES)
const VALID_PRIORITIES = new Set<Priority>(['STANDARD', 'EXPEDITED', 'CRITICAL'])

export type EngineStateResult =
  | { ok: true; state: StoreState; shipment?: Shipment }
  | { ok: false; errors: string[] }

export interface UpdateStatusInput {
  shipmentId: string
  status: ShipmentStatus
  checkpoint?: string
  message?: string
}

function makeEvent(
  tsMs: number,
  shipmentId: string | null,
  type: ShipmentEventType,
  message: string,
  seq: number,
): ShipmentEvent {
  return {
    id: `EV-${tsMs.toString(36)}-${seq}`,
    ts: new Date(tsMs).toISOString(),
    shipmentId,
    type,
    message,
  }
}

export function computeEta(
  distanceKm: number,
  progress: number,
  status: ShipmentStatus,
  nowMs: number,
  speedKmh: number = 62,
): string {
  if (status === 'DELIVERED') return new Date(nowMs).toISOString()
  const effectiveSpeed = Math.max(20, speedKmh)
  const remainingH = (distanceKm * Math.max(0, 1 - progress / 100)) / effectiveSpeed
  const penalty = status === 'DELAYED' ? DELAY_PENALTY_H : 0
  return new Date(nowMs + (remainingH + penalty) * 3_600_000).toISOString()
}

function nextShipmentId(shipments: Shipment[]): string {
  const max = shipments.reduce(
    (m, s) => Math.max(m, Number(s.id.replace('SHP-', '')) || 0),
    1000,
  )
  return `SHP-${max + 1}`
}

function deterministicTickStep(
  shipment: Shipment,
  lastTickAt: string,
  index: number,
): number {
  const key = `${shipment.id}:${shipment.progress}:${lastTickAt}:${index}`
  let hash = 2166136261
  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return 4 + ((hash >>> 0) % 5) // 4..8%
}

interface SeedRow {
  paperSku: string
  reams: number
  originWarehouseId: string
  destinationBranchId: string
  supplierId: string
  carrier: string
  priority: Priority
  status: ShipmentStatus
  progress: number
  speedKmh: number
  ageMin: number
  lastUpdateMin: number
  checkpointOverride?: string
}

const INDIAN_SEED_ROWS: SeedRow[] = [
  {
    paperSku: 'DM-75GSM-A4',
    reams: 1800,
    originWarehouseId: 'WH-BLR',
    destinationBranchId: 'BR-CHN',
    supplierId: 'SUP-TNPL',
    carrier: 'Delhivery Freight',
    priority: 'EXPEDITED',
    status: 'IN_TRANSIT',
    progress: 54,
    speedKmh: 72,
    ageMin: 210,
    lastUpdateMin: 2,
  },
  {
    paperSku: 'DM-RCY-A4',
    reams: 1200,
    originWarehouseId: 'WH-BLR',
    destinationBranchId: 'BR-HYD',
    supplierId: 'SUP-GVR',
    carrier: 'Rivigo Linehaul',
    priority: 'STANDARD',
    status: 'IN_TRANSIT',
    progress: 32,
    speedKmh: 64,
    ageMin: 185,
    lastUpdateMin: 4,
  },
  {
    paperSku: 'DM-80GSM-A4',
    reams: 650,
    originWarehouseId: 'WH-BLR',
    destinationBranchId: 'BR-MYS',
    supplierId: 'SUP-WCP',
    carrier: 'Blue Dart Surface',
    priority: 'STANDARD',
    status: 'DELIVERED',
    progress: 100,
    speedKmh: 0,
    ageMin: 240,
    lastUpdateMin: 35,
  },
  {
    paperSku: 'DM-120GSM-A3',
    reams: 480,
    originWarehouseId: 'WH-BLR',
    destinationBranchId: 'BR-HBL',
    supplierId: 'SUP-BILT',
    carrier: 'TCI Express',
    priority: 'CRITICAL',
    status: 'DELAYED',
    progress: 48,
    speedKmh: 22,
    ageMin: 420,
    lastUpdateMin: 28,
    checkpointOverride: 'Chitradurga Wind Corridor (NH-48 Diversion)',
  },
  {
    paperSku: 'DM-75GSM-A4',
    reams: 2400,
    originWarehouseId: 'WH-CHN',
    destinationBranchId: 'BR-COK',
    supplierId: 'SUP-TNPL',
    carrier: 'Delhivery Freight',
    priority: 'EXPEDITED',
    status: 'DELAYED',
    progress: 61,
    speedKmh: 18,
    ageMin: 560,
    lastUpdateMin: 44,
    checkpointOverride: 'Walayar / Palakkad Checkpost (Permit Hold)',
  },
  {
    paperSku: 'DM-90GSM-LGL',
    reams: 900,
    originWarehouseId: 'WH-MUM',
    destinationBranchId: 'BR-PUN',
    supplierId: 'SUP-BILT',
    carrier: 'Blue Dart Surface',
    priority: 'CRITICAL',
    status: 'MISSING',
    progress: 58,
    speedKmh: 0,
    ageMin: 780,
    lastUpdateMin: 165,
    checkpointOverride: 'Khandala / Lonavala Ghat (GPS Signal Lost)',
  },
  {
    paperSku: 'DM-RCY-A4',
    reams: 1500,
    originWarehouseId: 'WH-BLR',
    destinationBranchId: 'BR-WFD',
    supplierId: 'SUP-GVR',
    carrier: 'Rivigo Linehaul',
    priority: 'STANDARD',
    status: 'DISPATCHED',
    progress: 0,
    speedKmh: 0,
    ageMin: 10,
    lastUpdateMin: 10,
  },
  {
    paperSku: 'DM-80GSM-A4',
    reams: 1100,
    originWarehouseId: 'WH-CHN',
    destinationBranchId: 'BR-CHN',
    supplierId: 'SUP-TNPL',
    carrier: 'TCI Express',
    priority: 'STANDARD',
    status: 'DELIVERED',
    progress: 100,
    speedKmh: 0,
    ageMin: 150,
    lastUpdateMin: 22,
  },
]

export function createInitialState(nowMs: number = Date.now()): StoreState {
  const shipments: Shipment[] = INDIAN_SEED_ROWS.map((row, idx) => {
    const distanceKm = getRouteDistanceKm(row.originWarehouseId, row.destinationBranchId)
    const pos = interpolateRoutePosition(
      row.originWarehouseId,
      row.destinationBranchId,
      row.progress,
    )
    const supplier = lookup.supplier(row.supplierId)
    const updatedAtMs = nowMs - row.lastUpdateMin * MIN
    const checkpoint =
      row.checkpointOverride ??
      getCheckpointForProgress(
        row.originWarehouseId,
        row.destinationBranchId,
        row.progress,
      )

    return {
      id: `SHP-${1001 + idx}`,
      paperSku: row.paperSku,
      reams: row.reams,
      originWarehouseId: row.originWarehouseId,
      destinationBranchId: row.destinationBranchId,
      supplierId: row.supplierId,
      carrier: row.carrier,
      priority: row.priority,
      distanceKm,
      status: row.status,
      progress: row.progress,
      checkpoint,
      etaIso: computeEta(
        distanceKm,
        row.progress,
        row.status,
        row.status === 'DELIVERED' ? updatedAtMs : nowMs,
        row.speedKmh || PRIORITY_SPEED_KMH[row.priority],
      ),
      dispatchedAt: new Date(nowMs - row.ageMin * MIN).toISOString(),
      updatedAt: new Date(updatedAtMs).toISOString(),
      co2Kg: estimateCo2Kg(row.reams, distanceKm),
      recycledPct: supplier?.recycledPct ?? 0,
      currentLng: pos.lng,
      currentLat: pos.lat,
      bearing: pos.bearing,
      speedKmh: row.speedKmh,
    }
  })

  const events: ShipmentEvent[] = []
  let seq = 1
  for (const s of shipments) {
    const dispatchedMs = Date.parse(s.dispatchedAt)
    const updatedMs = Date.parse(s.updatedAt)
    const destName = getHubLabel(s.destinationBranchId)
    const originName = getHubLabel(s.originWarehouseId)
    const cargoSummary = `${getProductLabel(s.paperSku).name} (${s.reams.toLocaleString()} reams)`

    events.push(
      makeEvent(
        dispatchedMs,
        s.id,
        'DISPATCHED',
        `${cargoSummary} — Dispatched from ${originName} to ${destName}`,
        seq++,
      ),
    )

    if (s.status === 'DELAYED') {
      events.push(
        makeEvent(
          updatedMs,
          s.id,
          'DELAY',
          `${cargoSummary} — Carrier ${s.carrier} reported delay near ${s.checkpoint}`,
          seq++,
        ),
      )
    } else if (s.status === 'MISSING') {
      events.push(
        makeEvent(
          updatedMs,
          s.id,
          'MISSING',
          `${cargoSummary} — No telemetry ping since ${s.checkpoint}. Flagged Missing`,
          seq++,
        ),
      )
    } else if (s.status === 'DELIVERED') {
      events.push(
        makeEvent(
          updatedMs,
          s.id,
          'DELIVERED',
          `${cargoSummary} — Signed POD received at ${destName}`,
          seq++,
        ),
      )
    } else if (s.status === 'IN_TRANSIT') {
      events.push(
        makeEvent(
          updatedMs,
          s.id,
          'CHECKPOINT',
          `${cargoSummary} — Passed ${s.checkpoint} at ${s.progress}% (${s.speedKmh ?? 64} KM/H)`,
          seq++,
        ),
      )
    }
  }

  events.push(
    makeEvent(nowMs, null, 'SYSTEM', 'Indian corridor telemetry feed connected (8 loads)', seq++),
  )
  events.sort((a, b) => Date.parse(b.ts) - Date.parse(a.ts))

  return {
    schemaVersion: 1,
    simulationActive: true,
    lastTickAt: new Date(nowMs).toISOString(),
    shipments,
    events,
    inventory: createInitialInventory(),
    demandHistory: createInitialDemandHistory(),
    restockOrders: createInitialRestockOrders(),
    simulation: createInitialSimulationState(),
  }
}

export function validateDispatchInput(input: DispatchInput): string[] {
  const errors: string[] = []
  const paperSku = typeof input.paperSku === 'string' ? input.paperSku.trim() : ''
  const carrier = typeof input.carrier === 'string' ? input.carrier.trim() : ''

  if (!paperSku || !PAPER_SKUS.some((p) => p.id === paperSku)) {
    errors.push('Select a valid paper SKU.')
  }

  const reamsNum = typeof input.reams === 'number' ? input.reams : Number(input.reams)
  if (
    input.reams === '' ||
    !Number.isInteger(reamsNum) ||
    reamsNum < 1 ||
    reamsNum > 5000
  ) {
    errors.push('Reams must be a whole number between 1 and 5,000.')
  }

  const origin = lookup.warehouse(input.originWarehouseId)
  if (!origin && !WAREHOUSES.some((w) => w.id === input.originWarehouseId)) {
    errors.push('Select a valid origin warehouse.')
  }

  const dest = lookup.branch(input.destinationBranchId)
  if (!dest && !BRANCHES.some((b) => b.id === input.destinationBranchId)) {
    errors.push('Select a valid destination branch.')
  }

  if (
    input.originWarehouseId &&
    input.destinationBranchId &&
    input.originWarehouseId.trim() === input.destinationBranchId.trim()
  ) {
    errors.push('Origin warehouse and destination branch must differ.')
  }

  if (!SUPPLIERS.some((s) => s.id === input.supplierId)) {
    errors.push('Select a valid supplier.')
  }

  if (!carrier) {
    errors.push('Select a carrier.')
  }

  if (input.distanceKm !== '' && input.distanceKm !== undefined) {
    const distNum = Number(input.distanceKm)
    if (!Number.isFinite(distNum) || distNum < 1 || distNum > 3000) {
      errors.push('Distance must be between 1 and 3,000 km.')
    } else if (origin && dest && origin.city === dest.city && distNum > 80) {
      errors.push(
        `Origin and destination are both in ${dest.city}. Local runs cannot exceed 80 km.`,
      )
    }
  }

  return errors
}

export function createShipment(
  state: StoreState,
  input: DispatchInput,
  nowMs: number = Date.now(),
): EngineStateResult {
  const errors = validateDispatchInput(input)
  if (errors.length > 0) {
    return { ok: false, errors }
  }

  const reams = Number(input.reams)
  const priority: Priority = VALID_PRIORITIES.has(input.priority)
    ? input.priority
    : 'STANDARD'
  const distanceKm =
    input.distanceKm === '' || input.distanceKm === undefined
      ? getRouteDistanceKm(input.originWarehouseId, input.destinationBranchId)
      : Math.round(Number(input.distanceKm))

  const iso = new Date(nowMs).toISOString()
  const pos = interpolateRoutePosition(
    input.originWarehouseId,
    input.destinationBranchId,
    0,
  )
  const checkpoint = getCheckpointForProgress(
    input.originWarehouseId,
    input.destinationBranchId,
    0,
  )
  const id = nextShipmentId(state.shipments)

  const shipment: Shipment = {
    id,
    paperSku: input.paperSku.trim(),
    reams,
    originWarehouseId: input.originWarehouseId,
    destinationBranchId: input.destinationBranchId,
    supplierId: input.supplierId,
    carrier: input.carrier.trim(),
    priority,
    distanceKm,
    status: 'DISPATCHED',
    progress: 0,
    checkpoint,
    etaIso: computeEta(distanceKm, 0, 'DISPATCHED', nowMs, PRIORITY_SPEED_KMH[priority]),
    dispatchedAt: iso,
    updatedAt: iso,
    co2Kg: estimateCo2Kg(reams, distanceKm),
    recycledPct: lookup.supplier(input.supplierId)?.recycledPct ?? 0,
    currentLng: pos.lng,
    currentLat: pos.lat,
    bearing: pos.bearing,
    speedKmh: 0,
  }

  const originName = getHubLabel(shipment.originWarehouseId)
  const destName = getHubLabel(shipment.destinationBranchId)
  const productName = getProductLabel(shipment.paperSku).name
  const event = makeEvent(
    nowMs,
    shipment.id,
    'DISPATCHED',
    `${productName} (${reams.toLocaleString()} reams) — Dispatched from ${originName} to ${destName}`,
    state.events.length + 1,
  )

  return {
    ok: true,
    shipment,
    state: {
      ...state,
      shipments: [shipment, ...state.shipments],
      events: [event, ...state.events].slice(0, MAX_EVENTS_LOG),
    },
  }
}

function creditInventoryOnDeliveries(
  inventory: StoreState['inventory'],
  deliveredLoads: Array<{ hubId: string; sku: string; reams: number }>,
  iso: string,
): StoreState['inventory'] {
  if (!inventory || deliveredLoads.length === 0) return inventory
  return inventory.map((item) => {
    const added = deliveredLoads
      .filter((d) => d.hubId === item.hubId && d.sku === item.sku)
      .reduce((sum, d) => sum + d.reams, 0)
    if (added <= 0) return item
    return {
      ...item,
      onHandReams: Math.min(item.maxCapacityReams, item.onHandReams + added),
      updatedAt: iso,
    }
  })
}

export function updateShipmentStatus(
  state: StoreState,
  input: UpdateStatusInput,
  nowMs: number = Date.now(),
): EngineStateResult {
  const id = typeof input.shipmentId === 'string' ? input.shipmentId.trim() : ''
  if (!id) {
    return { ok: false, errors: ['Shipment ID is required.'] }
  }
  if (!VALID_STATUSES.has(input.status)) {
    return { ok: false, errors: [`Invalid shipment status: ${String(input.status)}`] }
  }

  const target = state.shipments.find((s) => s.id === id)
  if (!target) {
    return { ok: false, errors: [`Shipment ${id} not found.`] }
  }

  if (
    target.status === 'DELIVERED' &&
    (input.status === 'DISPATCHED' || input.status === 'IN_TRANSIT')
  ) {
    return {
      ok: false,
      errors: ['Cannot revert a DELIVERED shipment to an active transit state.'],
    }
  }

  if (target.status === input.status && !input.checkpoint && !input.message) {
    return { ok: true, shipment: target, state }
  }

  const iso = new Date(nowMs).toISOString()
  const progress =
    input.status === 'DELIVERED'
      ? 100
      : input.status === 'DISPATCHED'
        ? 0
        : target.progress

  const speedKmh =
    input.status === 'DELIVERED' || input.status === 'DISPATCHED' || input.status === 'MISSING'
      ? 0
      : input.status === 'DELAYED'
        ? 20
        : target.speedKmh && target.speedKmh > 25
          ? target.speedKmh
          : PRIORITY_SPEED_KMH[target.priority]

  const pos = interpolateRoutePosition(
    target.originWarehouseId,
    target.destinationBranchId,
    progress,
  )
  const checkpoint =
    typeof input.checkpoint === 'string' && input.checkpoint.trim()
      ? input.checkpoint.trim()
      : getCheckpointForProgress(
          target.originWarehouseId,
          target.destinationBranchId,
          progress,
        )

  const updated: Shipment = {
    ...target,
    status: input.status,
    progress,
    checkpoint,
    updatedAt: iso,
    etaIso: computeEta(
      target.distanceKm,
      progress,
      input.status,
      nowMs,
      speedKmh || PRIORITY_SPEED_KMH[target.priority],
    ),
    currentLng: pos.lng,
    currentLat: pos.lat,
    bearing: pos.bearing,
    speedKmh,
  }

  const eventType: ShipmentEventType =
    input.status === 'MISSING'
      ? 'MISSING'
      : input.status === 'DELIVERED'
        ? 'DELIVERED'
        : input.status === 'DELAYED'
          ? 'DELAY'
          : 'STATUS_CHANGE'

  const cargoSummary = `${getProductLabel(target.paperSku).name} (${target.reams.toLocaleString()} reams)`
  const destName = getHubLabel(target.destinationBranchId)
  const message =
    typeof input.message === 'string' && input.message.trim()
      ? input.message.trim()
      : input.status === 'MISSING'
        ? `${cargoSummary} — Flagged Missing by operator at ${checkpoint}. Carrier ${target.carrier} notified`
        : input.status === 'DELIVERED'
          ? `${cargoSummary} — Delivered to ${destName}`
          : `${cargoSummary} — Status changed ${getStatusLabel(target.status)} to ${getStatusLabel(input.status)} by operator`

  const event = makeEvent(nowMs, id, eventType, message, state.events.length + 1)

  const deliveredCredit =
    target.status !== 'DELIVERED' && input.status === 'DELIVERED'
      ? [{ hubId: target.destinationBranchId, sku: target.paperSku, reams: target.reams }]
      : []

  return {
    ok: true,
    shipment: updated,
    state: {
      ...state,
      shipments: state.shipments.map((s) => (s.id === id ? updated : s)),
      inventory: creditInventoryOnDeliveries(state.inventory, deliveredCredit, iso),
      events: [event, ...state.events].slice(0, MAX_EVENTS_LOG),
    },
  }
}

export function toggleSimulation(state: StoreState, active?: boolean, nowMs: number = Date.now()): StoreState {
  const nextActive = typeof active === 'boolean' ? active : !state.simulationActive
  const event = makeEvent(
    nowMs,
    null,
    'SYSTEM',
    nextActive ? 'Live feed resumed' : 'Live feed paused by operator',
    state.events.length + 1,
  )
  return {
    ...state,
    simulationActive: nextActive,
    events: [event, ...state.events].slice(0, MAX_EVENTS_LOG),
  }
}

export function advanceSimulationTick(
  state: StoreState,
  nowMs: number = Date.now(),
): StoreState {
  const iso = new Date(nowMs).toISOString()
  const newEvents: ShipmentEvent[] = []
  let seq = state.events.length + 1

  const deliveredCredits: Array<{ hubId: string; sku: string; reams: number }> = []

  const shipments = state.shipments.map((s, idx) => {
    if (s.status === 'DISPATCHED') {
      const step = deterministicTickStep(s, state.lastTickAt, idx)
      const progress = Math.min(100, s.progress + step)
      const delivered = progress >= 100
      if (delivered) {
        deliveredCredits.push({
          hubId: s.destinationBranchId,
          sku: s.paperSku,
          reams: s.reams,
        })
      }
      const nextStatus: ShipmentStatus = delivered ? 'DELIVERED' : 'IN_TRANSIT'
      const speedKmh = delivered ? 0 : PRIORITY_SPEED_KMH[s.priority]
      const pos = interpolateRoutePosition(
        s.originWarehouseId,
        s.destinationBranchId,
        progress,
      )
      const checkpoint = getCheckpointForProgress(
        s.originWarehouseId,
        s.destinationBranchId,
        progress,
      )
      const originName = getHubLabel(s.originWarehouseId)
      const destName = getHubLabel(s.destinationBranchId)
      const cargoSummary = `${getProductLabel(s.paperSku).name} (${s.reams.toLocaleString()} reams)`

      newEvents.push(
        makeEvent(
          nowMs,
          s.id,
          delivered ? 'DELIVERED' : 'PICKUP',
          delivered
            ? `${cargoSummary} — Delivered to ${destName}`
            : `${cargoSummary} — Picked up by ${s.carrier} at ${originName} (${progress}%)`,
          seq++,
        ),
      )

      return {
        ...s,
        status: nextStatus,
        progress,
        checkpoint,
        updatedAt: iso,
        etaIso: computeEta(s.distanceKm, progress, nextStatus, nowMs, speedKmh || 62),
        currentLng: pos.lng,
        currentLat: pos.lat,
        bearing: pos.bearing,
        speedKmh,
      }
    }

    if (s.status === 'IN_TRANSIT') {
      const step = deterministicTickStep(s, state.lastTickAt, idx)
      const progress = Math.min(100, s.progress + step)
      const delivered = progress >= 100
      if (delivered) {
        deliveredCredits.push({
          hubId: s.destinationBranchId,
          sku: s.paperSku,
          reams: s.reams,
        })
      }
      const nextStatus: ShipmentStatus = delivered ? 'DELIVERED' : 'IN_TRANSIT'
      const speedKmh = delivered
        ? 0
        : s.speedKmh && s.speedKmh > 25
          ? s.speedKmh
          : PRIORITY_SPEED_KMH[s.priority]
      const pos = interpolateRoutePosition(
        s.originWarehouseId,
        s.destinationBranchId,
        progress,
      )
      const checkpoint = getCheckpointForProgress(
        s.originWarehouseId,
        s.destinationBranchId,
        progress,
      )

      const cargoSummary = `${getProductLabel(s.paperSku).name} (${s.reams.toLocaleString()} reams)`

      if (delivered) {
        const destName = getHubLabel(s.destinationBranchId)
        newEvents.push(
          makeEvent(
            nowMs,
            s.id,
            'DELIVERED',
            `${cargoSummary} — Delivered to ${destName}`,
            seq++,
          ),
        )
      } else if (checkpoint !== s.checkpoint) {
        newEvents.push(
          makeEvent(
            nowMs,
            s.id,
            'CHECKPOINT',
            `${cargoSummary} — Passed ${checkpoint} at ${progress}% (${speedKmh} KM/H)`,
            seq++,
          ),
        )
      }

      return {
        ...s,
        status: nextStatus,
        progress,
        checkpoint,
        updatedAt: iso,
        etaIso: computeEta(s.distanceKm, progress, nextStatus, nowMs, speedKmh || 62),
        currentLng: pos.lng,
        currentLat: pos.lat,
        bearing: pos.bearing,
        speedKmh,
      }
    }

    return s
  })

  return {
    ...state,
    lastTickAt: iso,
    shipments,
    inventory: creditInventoryOnDeliveries(state.inventory, deliveredCredits, iso),
    events: [...newEvents.reverse(), ...state.events].slice(0, MAX_EVENTS_LOG),
  }
}

export type { MutationResult }

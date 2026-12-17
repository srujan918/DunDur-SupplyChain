import {
  BRANCHES,
  CARRIERS,
  PAPER_SKUS,
  SUPPLIERS,
  WAREHOUSES,
  checkpointFor,
  estimateCo2Kg,
  lookup,
} from './reference'
import type {
  DispatchInput,
  Shipment,
  ShipmentEvent,
  ShipmentEventType,
  ShipmentStatus,
} from './types'

const AVG_SPEED_KMH = 55
const DELAY_PENALTY_H = 3
const MIN = 60_000

export interface ShipmentState {
  shipments: Shipment[]
  events: ShipmentEvent[]
}

let eventSeq = 0
export function makeEvent(
  ts: number,
  shipmentId: string | null,
  type: ShipmentEventType,
  message: string,
): ShipmentEvent {
  eventSeq += 1
  return { id: `EV-${ts.toString(36)}-${eventSeq}`, ts: new Date(ts).toISOString(), shipmentId, type, message }
}

export function computeEta(distanceKm: number, progress: number, status: ShipmentStatus, now: number) {
  if (status === 'DELIVERED') return new Date(now).toISOString()
  const remainingH = (distanceKm * (1 - progress / 100)) / AVG_SPEED_KMH
  const penalty = status === 'DELAYED' ? DELAY_PENALTY_H : 0
  return new Date(now + (remainingH + penalty) * 3_600_000).toISOString()
}

function nextShipmentId(shipments: Shipment[]) {
  const max = shipments.reduce((m, s) => Math.max(m, Number(s.id.replace('SHP-', '')) || 0), 1000)
  return `SHP-${max + 1}`
}

type SeedRow = Pick<
  Shipment,
  | 'paperSku'
  | 'reams'
  | 'originWarehouseId'
  | 'destinationBranchId'
  | 'supplierId'
  | 'carrier'
  | 'priority'
  | 'distanceKm'
  | 'status'
  | 'progress'
> & { ageMin: number; lastUpdateMin: number }

const SEED: SeedRow[] = [
  { paperSku: 'DM-20LB-LTR', reams: 1200, originWarehouseId: 'WH-SCR', destinationBranchId: 'BR-STM', supplierId: 'SUP-LPF', carrier: 'Keystone Freight', priority: 'EXPEDITED', distanceKm: 245, status: 'IN_TRANSIT', progress: 42, ageMin: 190, lastUpdateMin: 2 },
  { paperSku: 'DM-RCY-LTR', reams: 800, originWarehouseId: 'WH-SCR', destinationBranchId: 'BR-NSH', supplierId: 'SUP-GVR', carrier: 'Northeast LTL', priority: 'STANDARD', distanceKm: 420, status: 'IN_TRANSIT', progress: 18, ageMin: 140, lastUpdateMin: 4 },
  { paperSku: 'DM-24LB-LGL', reams: 350, originWarehouseId: 'WH-UTI', destinationBranchId: 'BR-ALB', supplierId: 'SUP-GLP', carrier: 'DM In-House Fleet', priority: 'STANDARD', distanceKm: 152, status: 'IN_TRANSIT', progress: 71, ageMin: 165, lastUpdateMin: 1 },
  { paperSku: 'DM-CARD-110', reams: 220, originWarehouseId: 'WH-SCR', destinationBranchId: 'BR-BUF', supplierId: 'SUP-SFT', carrier: 'Vance Logistics', priority: 'CRITICAL', distanceKm: 395, status: 'DELAYED', progress: 55, ageMin: 480, lastUpdateMin: 38 },
  { paperSku: 'DM-20LB-LTR', reams: 1500, originWarehouseId: 'WH-UTI', destinationBranchId: 'BR-AKR', supplierId: 'SUP-LPF', carrier: 'Northeast LTL', priority: 'STANDARD', distanceKm: 610, status: 'DELAYED', progress: 33, ageMin: 720, lastUpdateMin: 52 },
  { paperSku: 'DM-COLOR-28', reams: 400, originWarehouseId: 'WH-NSH', destinationBranchId: 'BR-YNK', supplierId: 'SUP-GLP', carrier: 'Keystone Freight', priority: 'EXPEDITED', distanceKm: 330, status: 'MISSING', progress: 64, ageMin: 960, lastUpdateMin: 214 },
  { paperSku: 'DM-RCY-LTR', reams: 600, originWarehouseId: 'WH-SCR', destinationBranchId: 'BR-UTI', supplierId: 'SUP-GVR', carrier: 'DM In-House Fleet', priority: 'STANDARD', distanceKm: 210, status: 'DISPATCHED', progress: 0, ageMin: 12, lastUpdateMin: 12 },
  { paperSku: 'DM-24LB-LGL', reams: 900, originWarehouseId: 'WH-SCR', destinationBranchId: 'BR-SCR', supplierId: 'SUP-LPF', carrier: 'DM In-House Fleet', priority: 'STANDARD', distanceKm: 18, status: 'DELIVERED', progress: 100, ageMin: 95, lastUpdateMin: 41 },
]

export function createSeedState(now: number): ShipmentState {
  const shipments: Shipment[] = SEED.map((row, i) => {
    const supplier = lookup.supplier(row.supplierId)
    const updatedAt = now - row.lastUpdateMin * MIN
    return {
      id: `SHP-${1001 + i}`,
      paperSku: row.paperSku,
      reams: row.reams,
      originWarehouseId: row.originWarehouseId,
      destinationBranchId: row.destinationBranchId,
      supplierId: row.supplierId,
      carrier: row.carrier,
      priority: row.priority,
      distanceKm: row.distanceKm,
      status: row.status,
      progress: row.progress,
      checkpoint: checkpointFor(row.progress),
      etaIso: computeEta(row.distanceKm, row.progress, row.status, row.status === 'DELIVERED' ? updatedAt : now),
      dispatchedAt: new Date(now - row.ageMin * MIN).toISOString(),
      updatedAt: new Date(updatedAt).toISOString(),
      co2Kg: estimateCo2Kg(row.reams, row.distanceKm),
      recycledPct: supplier?.recycledPct ?? 0,
    }
  })

  const events: ShipmentEvent[] = []
  for (const s of shipments) {
    const dispatched = Date.parse(s.dispatchedAt)
    const dest = lookup.branch(s.destinationBranchId)?.name ?? s.destinationBranchId
    events.push(makeEvent(dispatched, s.id, 'DISPATCHED', `${s.reams} reams ${s.paperSku} dispatched from ${s.originWarehouseId} to ${dest}`))
    const updated = Date.parse(s.updatedAt)
    if (s.status === 'DELAYED') events.push(makeEvent(updated, s.id, 'DELAY', `Carrier ${s.carrier} reported delay at ${s.checkpoint}`))
    if (s.status === 'MISSING') events.push(makeEvent(updated, s.id, 'MISSING', `No telemetry since ${s.checkpoint}. Flagged missing`))
    if (s.status === 'DELIVERED') events.push(makeEvent(updated, s.id, 'DELIVERED', `Signed for at ${dest} branch`))
    if (s.status === 'IN_TRANSIT') events.push(makeEvent(updated, s.id, 'CHECKPOINT', `Passed ${s.checkpoint} at ${s.progress}%`))
  }
  events.push(makeEvent(now, null, 'SYSTEM', 'Feed connected. 8 shipments loaded'))
  events.sort((a, b) => Date.parse(b.ts) - Date.parse(a.ts))
  return { shipments, events }
}

export function advanceSimulation(state: ShipmentState, now: number): ShipmentState {
  const newEvents: ShipmentEvent[] = []
  const iso = new Date(now).toISOString()

  const shipments = state.shipments.map((s) => {
    if (s.status === 'DISPATCHED') {
      if (Math.random() > 0.25) return s
      newEvents.push(makeEvent(now, s.id, 'PICKUP', `Picked up by ${s.carrier} at ${s.originWarehouseId}`))
      return { ...s, status: 'IN_TRANSIT' as const, progress: 2, checkpoint: checkpointFor(2), updatedAt: iso, etaIso: computeEta(s.distanceKm, 2, 'IN_TRANSIT', now) }
    }

    if (s.status !== 'IN_TRANSIT') return s

    if (Math.random() < 0.015) {
      newEvents.push(makeEvent(now, s.id, 'DELAY', `Congestion reported near ${s.checkpoint}. ETA pushed ${DELAY_PENALTY_H}h`))
      return { ...s, status: 'DELAYED' as const, updatedAt: iso, etaIso: computeEta(s.distanceKm, s.progress, 'DELAYED', now) }
    }

    const step = Math.round((1 + Math.random() * 5) * (s.priority === 'CRITICAL' ? 1.4 : 1))
    const progress = Math.min(100, s.progress + step)
    const checkpoint = checkpointFor(progress)

    if (progress >= 100) {
      const dest = lookup.branch(s.destinationBranchId)?.name ?? s.destinationBranchId
      newEvents.push(makeEvent(now, s.id, 'DELIVERED', `Delivered to ${dest} branch. ${s.reams} reams received`))
      return { ...s, status: 'DELIVERED' as const, progress: 100, checkpoint, updatedAt: iso, etaIso: iso }
    }

    if (checkpoint !== s.checkpoint) {
      newEvents.push(makeEvent(now, s.id, 'CHECKPOINT', `Passed ${checkpoint} at ${progress}%`))
    }
    return { ...s, progress, checkpoint, updatedAt: iso, etaIso: computeEta(s.distanceKm, progress, 'IN_TRANSIT', now) }
  })

  if (newEvents.length === 0 && shipments.every((s, i) => s === state.shipments[i])) return state
  return { shipments, events: [...newEvents.reverse(), ...state.events] }
}

export function validateDispatch(input: DispatchInput): string[] {
  const errors: string[] = []
  if (!PAPER_SKUS.some((p) => p.id === input.paperSku)) errors.push('Select a paper SKU.')
  if (input.reams === '' || !Number.isInteger(input.reams) || input.reams < 1 || input.reams > 5000)
    errors.push('Reams must be a whole number between 1 and 5,000.')
  if (!WAREHOUSES.some((w) => w.id === input.originWarehouseId)) errors.push('Select an origin warehouse.')
  if (!BRANCHES.some((b) => b.id === input.destinationBranchId)) errors.push('Select a destination branch.')
  if (!SUPPLIERS.some((s) => s.id === input.supplierId)) errors.push('Select a supplier.')
  if (!CARRIERS.includes(input.carrier)) errors.push('Select a carrier.')
  if (input.distanceKm === '' || !Number.isFinite(input.distanceKm) || input.distanceKm < 1 || input.distanceKm > 3000)
    errors.push('Distance must be between 1 and 3,000 km.')
  const origin = lookup.warehouse(input.originWarehouseId)
  const dest = lookup.branch(input.destinationBranchId)
  if (origin && dest && origin.city === dest.city && input.distanceKm !== '' && input.distanceKm > 80)
    errors.push(`Origin and destination are both in ${dest.city}. Local runs cannot exceed 80 km.`)
  if (input.priority === 'CRITICAL' && input.carrier === 'Northeast LTL')
    errors.push('Northeast LTL does not accept CRITICAL priority loads.')
  return errors
}

export function createShipment(state: ShipmentState, input: DispatchInput, now: number): ShipmentState {
  const reams = Number(input.reams)
  const distanceKm = Number(input.distanceKm)
  const iso = new Date(now).toISOString()
  const shipment: Shipment = {
    id: nextShipmentId(state.shipments),
    paperSku: input.paperSku,
    reams,
    originWarehouseId: input.originWarehouseId,
    destinationBranchId: input.destinationBranchId,
    supplierId: input.supplierId,
    carrier: input.carrier,
    priority: input.priority,
    distanceKm,
    status: 'DISPATCHED',
    progress: 0,
    checkpoint: checkpointFor(0),
    etaIso: computeEta(distanceKm, 0, 'DISPATCHED', now),
    dispatchedAt: iso,
    updatedAt: iso,
    co2Kg: estimateCo2Kg(reams, distanceKm),
    recycledPct: lookup.supplier(input.supplierId)?.recycledPct ?? 0,
  }
  const dest = lookup.branch(shipment.destinationBranchId)?.name ?? shipment.destinationBranchId
  const event = makeEvent(now, shipment.id, 'DISPATCHED', `${reams} reams ${shipment.paperSku} dispatched from ${shipment.originWarehouseId} to ${dest}`)
  return { shipments: [shipment, ...state.shipments], events: [event, ...state.events] }
}

export function setShipmentStatus(
  state: ShipmentState,
  id: string,
  status: ShipmentStatus,
  now: number,
): ShipmentState {
  const target = state.shipments.find((s) => s.id === id)
  if (!target || target.status === status) return state
  const iso = new Date(now).toISOString()
  const progress = status === 'DELIVERED' ? 100 : status === 'DISPATCHED' ? 0 : target.progress
  const updated: Shipment = {
    ...target,
    status,
    progress,
    checkpoint: checkpointFor(progress),
    updatedAt: iso,
    etaIso: computeEta(target.distanceKm, progress, status, now),
  }
  const type: ShipmentEventType =
    status === 'MISSING' ? 'MISSING' : status === 'DELIVERED' ? 'DELIVERED' : status === 'DELAYED' ? 'DELAY' : 'STATUS_CHANGE'
  const message =
    status === 'MISSING'
      ? `Flagged missing by operator at ${updated.checkpoint}. Carrier ${target.carrier} notified`
      : `Status changed ${target.status} to ${status} by operator`
  return {
    shipments: state.shipments.map((s) => (s.id === id ? updated : s)),
    events: [makeEvent(now, id, type, message), ...state.events],
  }
}

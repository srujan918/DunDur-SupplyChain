import { promises as fs } from 'node:fs'
import path from 'node:path'
import {
  getCheckpointForProgress,
  getRouteDistanceKm,
  interpolateRoutePosition,
} from '@/lib/routes'
import { createInitialState } from '@/lib/shipmentEngine'
import { estimateCo2Kg, lookup } from '@/lib/shipments/reference'
import {
  SHIPMENT_STATUSES,
  type Priority,
  type Shipment,
  type ShipmentEvent,
  type ShipmentEventType,
  type ShipmentStatus,
  type StoreState,
} from '@/lib/shipments/types'

const DATA_DIR = path.join(process.cwd(), 'data')
const STORE_PATH = path.join(DATA_DIR, 'store.json')

const VALID_STATUSES = new Set<ShipmentStatus>(SHIPMENT_STATUSES)
const VALID_PRIORITIES = new Set<Priority>(['STANDARD', 'EXPEDITED', 'CRITICAL'])
const VALID_EVENT_TYPES = new Set<ShipmentEventType>([
  'DISPATCHED',
  'PICKUP',
  'CHECKPOINT',
  'STATUS_CHANGE',
  'DELAY',
  'MISSING',
  'DELIVERED',
  'SYSTEM',
])

function backfillShipment(
  raw: Partial<Shipment> & {
    progressPct?: number
    currentCheckpoint?: string
    estimatedCo2Kg?: number
    speedMph?: number
  },
  fallbackIso: string,
): { shipment: Shipment; changed: boolean } {
  let changed = false

  const id =
    typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : `SHP-${Date.now()}`
  if (id !== raw.id) changed = true

  const originWarehouseId =
    typeof raw.originWarehouseId === 'string' && raw.originWarehouseId.trim()
      ? raw.originWarehouseId.trim()
      : 'WH-BLR'
  if (originWarehouseId !== raw.originWarehouseId) changed = true

  const destinationBranchId =
    typeof raw.destinationBranchId === 'string' && raw.destinationBranchId.trim()
      ? raw.destinationBranchId.trim()
      : 'BR-CHN'
  if (destinationBranchId !== raw.destinationBranchId) changed = true

  const paperSku =
    typeof raw.paperSku === 'string' && raw.paperSku.trim()
      ? raw.paperSku.trim()
      : 'DM-75GSM-A4'
  if (paperSku !== raw.paperSku) changed = true

  const reams =
    typeof raw.reams === 'number' && Number.isFinite(raw.reams) && raw.reams > 0
      ? Math.round(raw.reams)
      : 1000
  if (reams !== raw.reams) changed = true

  const supplierId =
    typeof raw.supplierId === 'string' && raw.supplierId.trim()
      ? raw.supplierId.trim()
      : 'SUP-TNPL'
  if (supplierId !== raw.supplierId) changed = true

  const carrier =
    typeof raw.carrier === 'string' && raw.carrier.trim()
      ? raw.carrier.trim()
      : 'Delhivery Freight'
  if (carrier !== raw.carrier) changed = true

  const priority: Priority =
    raw.priority && VALID_PRIORITIES.has(raw.priority) ? raw.priority : 'STANDARD'
  if (priority !== raw.priority) changed = true

  const status: ShipmentStatus =
    raw.status && VALID_STATUSES.has(raw.status) ? raw.status : 'DISPATCHED'
  if (status !== raw.status) changed = true

  const rawProgress =
    typeof raw.progress === 'number' && Number.isFinite(raw.progress)
      ? raw.progress
      : typeof raw.progressPct === 'number' && Number.isFinite(raw.progressPct)
        ? raw.progressPct
        : status === 'DELIVERED'
          ? 100
          : 0
  const progress = Math.max(0, Math.min(100, rawProgress))
  if (progress !== raw.progress) changed = true

  const distanceKm =
    typeof raw.distanceKm === 'number' && Number.isFinite(raw.distanceKm) && raw.distanceKm > 0
      ? raw.distanceKm
      : getRouteDistanceKm(originWarehouseId, destinationBranchId)
  if (distanceKm !== raw.distanceKm) changed = true

  const checkpoint =
    typeof raw.checkpoint === 'string' && raw.checkpoint.trim()
      ? raw.checkpoint.trim()
      : typeof raw.currentCheckpoint === 'string' && raw.currentCheckpoint.trim()
        ? raw.currentCheckpoint.trim()
        : getCheckpointForProgress(originWarehouseId, destinationBranchId, progress)
  if (checkpoint !== raw.checkpoint) changed = true

  const pos = interpolateRoutePosition(originWarehouseId, destinationBranchId, progress)

  const currentLng =
    typeof raw.currentLng === 'number' && Number.isFinite(raw.currentLng)
      ? raw.currentLng
      : pos.lng
  if (currentLng !== raw.currentLng) changed = true

  const currentLat =
    typeof raw.currentLat === 'number' && Number.isFinite(raw.currentLat)
      ? raw.currentLat
      : pos.lat
  if (currentLat !== raw.currentLat) changed = true

  const bearing =
    typeof raw.bearing === 'number' && Number.isFinite(raw.bearing)
      ? raw.bearing
      : pos.bearing
  if (bearing !== raw.bearing) changed = true

  const speedKmh =
    typeof raw.speedKmh === 'number' && Number.isFinite(raw.speedKmh)
      ? raw.speedKmh
      : typeof raw.speedMph === 'number' && Number.isFinite(raw.speedMph)
        ? Math.round(raw.speedMph * 1.60934)
        : status === 'IN_TRANSIT'
          ? 64
          : status === 'DELAYED'
            ? 20
            : 0
  if (speedKmh !== raw.speedKmh) changed = true

  const co2Kg =
    typeof raw.co2Kg === 'number' && Number.isFinite(raw.co2Kg) && raw.co2Kg >= 0
      ? raw.co2Kg
      : typeof raw.estimatedCo2Kg === 'number' && Number.isFinite(raw.estimatedCo2Kg)
        ? raw.estimatedCo2Kg
        : estimateCo2Kg(reams, distanceKm)
  if (co2Kg !== raw.co2Kg) changed = true

  const recycledPct =
    typeof raw.recycledPct === 'number' && Number.isFinite(raw.recycledPct)
      ? raw.recycledPct
      : lookup.supplier(supplierId)?.recycledPct ?? 0
  if (recycledPct !== raw.recycledPct) changed = true

  const etaIso =
    typeof raw.etaIso === 'string' && raw.etaIso.trim() ? raw.etaIso : fallbackIso
  if (etaIso !== raw.etaIso) changed = true

  const updatedAt =
    typeof raw.updatedAt === 'string' && raw.updatedAt.trim() ? raw.updatedAt : fallbackIso
  if (updatedAt !== raw.updatedAt) changed = true

  const dispatchedAt =
    typeof raw.dispatchedAt === 'string' && raw.dispatchedAt.trim()
      ? raw.dispatchedAt
      : updatedAt
  if (dispatchedAt !== raw.dispatchedAt) changed = true

  return {
    shipment: {
      id,
      paperSku,
      reams,
      originWarehouseId,
      destinationBranchId,
      supplierId,
      carrier,
      priority,
      distanceKm,
      status,
      progress,
      checkpoint,
      etaIso,
      dispatchedAt,
      updatedAt,
      co2Kg,
      recycledPct,
      currentLng,
      currentLat,
      bearing,
      speedKmh,
    },
    changed,
  }
}

function backfillEvent(
  raw: Partial<ShipmentEvent> & { timestamp?: string },
  idx: number,
  fallbackIso: string,
): { event: ShipmentEvent; changed: boolean } {
  let changed = false

  const id =
    typeof raw.id === 'string' && raw.id.trim()
      ? raw.id.trim()
      : `EV-BACKFILL-${idx + 1}`
  if (id !== raw.id) changed = true

  const ts =
    typeof raw.ts === 'string' && raw.ts.trim()
      ? raw.ts
      : typeof raw.timestamp === 'string' && raw.timestamp.trim()
        ? raw.timestamp
        : fallbackIso
  if (ts !== raw.ts) changed = true

  const shipmentId =
    raw.shipmentId === null || typeof raw.shipmentId === 'string'
      ? raw.shipmentId
      : null
  if (shipmentId !== raw.shipmentId) changed = true

  const type: ShipmentEventType =
    raw.type && VALID_EVENT_TYPES.has(raw.type) ? raw.type : 'STATUS_CHANGE'
  if (type !== raw.type) changed = true

  const message =
    typeof raw.message === 'string' && raw.message.trim()
      ? raw.message
      : 'Shipment event recorded'
  if (message !== raw.message) changed = true

  return {
    event: { id, ts, shipmentId, type, message },
    changed,
  }
}

function backfillStore(raw: unknown): { state: StoreState; changed: boolean } {
  if (!raw || typeof raw !== 'object') {
    return { state: createInitialState(), changed: true }
  }

  const obj = raw as Partial<StoreState>
  const fallbackIso = new Date().toISOString()
  let changed = false

  if (obj.schemaVersion !== 1) changed = true

  const simulationActive =
    typeof obj.simulationActive === 'boolean' ? obj.simulationActive : true
  if (simulationActive !== obj.simulationActive) changed = true

  const lastTickAt =
    typeof obj.lastTickAt === 'string' && obj.lastTickAt.trim()
      ? obj.lastTickAt
      : fallbackIso
  if (lastTickAt !== obj.lastTickAt) changed = true

  if (!Array.isArray(obj.shipments)) {
    return { state: createInitialState(), changed: true }
  }

  const shipments: Shipment[] = []
  for (const item of obj.shipments) {
    if (!item || typeof item !== 'object') {
      changed = true
      continue
    }
    const res = backfillShipment(item as Partial<Shipment>, fallbackIso)
    if (res.changed) changed = true
    shipments.push(res.shipment)
  }

  const rawEvents = Array.isArray(obj.events) ? obj.events : []
  if (!Array.isArray(obj.events)) changed = true

  const events: ShipmentEvent[] = []
  rawEvents.forEach((item, idx) => {
    if (!item || typeof item !== 'object') {
      changed = true
      return
    }
    const res = backfillEvent(item as Partial<ShipmentEvent>, idx, fallbackIso)
    if (res.changed) changed = true
    events.push(res.event)
  })

  return {
    state: {
      schemaVersion: 1,
      simulationActive,
      lastTickAt,
      shipments,
      events,
    },
    changed,
  }
}

async function ensureDataDir(): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true })
}

export async function writeStore(state: StoreState): Promise<void> {
  await ensureDataDir()
  await fs.writeFile(STORE_PATH, JSON.stringify(state, null, 2), 'utf-8')
}

export async function readStore(): Promise<StoreState> {
  await ensureDataDir()

  try {
    const rawText = await fs.readFile(STORE_PATH, 'utf-8')
    if (!rawText.trim()) {
      const initial = createInitialState()
      await writeStore(initial)
      return initial
    }

    const parsed: unknown = JSON.parse(rawText)
    const { state, changed } = backfillStore(parsed)
    if (changed) {
      await writeStore(state)
    }
    return state
  } catch (err: unknown) {
    const code =
      err && typeof err === 'object' && 'code' in err
        ? (err as { code?: string }).code
        : undefined
    if (code === 'ENOENT' || err instanceof SyntaxError) {
      const initial = createInitialState()
      await writeStore(initial)
      return initial
    }
    throw err
  }
}

export async function resetStore(): Promise<StoreState> {
  const initial = createInitialState()
  await writeStore(initial)
  return initial
}

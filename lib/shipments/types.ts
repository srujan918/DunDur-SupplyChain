export const SHIPMENT_STATUSES = [
  'DISPATCHED',
  'IN_TRANSIT',
  'DELAYED',
  'MISSING',
  'DELIVERED',
] as const

export type ShipmentStatus = (typeof SHIPMENT_STATUSES)[number]

export const PRIORITIES = ['STANDARD', 'EXPEDITED', 'CRITICAL'] as const
export type Priority = (typeof PRIORITIES)[number]

export interface Location {
  id: string
  name: string
  city: string
}

export interface Supplier {
  id: string
  name: string
  recycledPct: number
}

export interface PaperSku {
  id: string
  label: string
}

export interface Shipment {
  id: string
  paperSku: string
  reams: number
  originWarehouseId: string
  destinationBranchId: string
  supplierId: string
  carrier: string
  priority: Priority
  distanceKm: number
  status: ShipmentStatus
  progress: number
  checkpoint: string
  etaIso: string
  dispatchedAt: string
  updatedAt: string
  co2Kg: number
  recycledPct: number
  currentLng?: number
  currentLat?: number
  bearing?: number
  speedKmh?: number
}

export type ShipmentEventType =
  | 'DISPATCHED'
  | 'PICKUP'
  | 'CHECKPOINT'
  | 'STATUS_CHANGE'
  | 'DELAY'
  | 'MISSING'
  | 'DELIVERED'
  | 'SYSTEM'

export interface ShipmentEvent {
  id: string
  ts: string
  shipmentId: string | null
  type: ShipmentEventType
  message: string
}

export interface StoreState {
  schemaVersion: 1
  simulationActive: boolean
  lastTickAt: string
  shipments: Shipment[]
  events: ShipmentEvent[]
}

export interface DispatchInput {
  paperSku: string
  reams: number | ''
  originWarehouseId: string
  destinationBranchId: string
  supplierId: string
  carrier: string
  priority: Priority
  distanceKm: number | ''
}

export type MutationResult = { ok: true } | { ok: false; errors: string[] }

export type StatusFilter = 'ALL' | ShipmentStatus

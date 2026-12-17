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

export interface InventoryItem {
  id: string
  hubId: string
  hubName: string
  sku: string
  productName: string
  isRecycled: boolean
  onHandReams: number
  maxCapacityReams: number
  reorderLeadTimeDays: number
  defaultSupplierId: string
  supplierName: string
  unitCostInr: number
  updatedAt: string
}

export interface DemandDay {
  date: string
  hubId: string
  sku: string
  consumedReams: number
}

export type RestockOrderStatus = 'PENDING' | 'APPROVED' | 'DISMISSED'

export interface RestockOrder {
  id: string
  orderNumber: string
  inventoryItemId: string
  hubId: string
  hubName: string
  sourceHubId: string
  sourceHubName: string
  sku: string
  productName: string
  supplierId: string
  supplierName: string
  recommendedReams: number
  approvedReams: number
  status: RestockOrderStatus
  reason: string
  linkedShipmentId?: string
  createdAt: string
  resolvedAt?: string
}

export interface SimulationState {
  simulatedDayOffset: number
  demandSurgePercent: number
  lastSimulatedAt?: string
}

export interface StoreState {
  schemaVersion: 1
  simulationActive: boolean
  lastTickAt: string
  shipments: Shipment[]
  events: ShipmentEvent[]
  inventory?: InventoryItem[]
  demandHistory?: DemandDay[]
  restockOrders?: RestockOrder[]
  simulation?: SimulationState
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

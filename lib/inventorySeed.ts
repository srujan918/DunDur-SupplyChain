import { getHubLabel, getProductLabel, getSupplierLabel } from '@/lib/labels'
import type {
  DemandDay,
  InventoryItem,
  RestockOrder,
  SimulationState,
} from '@/lib/shipments/types'

const SEED_ANCHOR_DATE = '2026-12-17'
const SEED_UPDATED_AT = '2026-12-17T08:00:00.000Z'
const DEMAND_WINDOW_DAYS = 30

interface InventorySeedSpec {
  id: string
  hubId: string
  sku: string
  onHandReams: number
  maxCapacityReams: number
  reorderLeadTimeDays: number
  defaultSupplierId: string
  unitCostInr: number
  baseDailyDemand: number
  trendPctOver30d: number
}

const INVENTORY_SPECS: InventorySeedSpec[] = [
  // Critical / Tight branch inventories impacted by disrupted CP-1 corridors
  {
    id: 'INV-001',
    hubId: 'BR-PUN',
    sku: 'DM-90GSM-LGL',
    onHandReams: 280,
    maxCapacityReams: 3000,
    reorderLeadTimeDays: 3,
    defaultSupplierId: 'SUP-BILT',
    unitCostInr: 390,
    baseDailyDemand: 175,
    trendPctOver30d: 8,
  },
  {
    id: 'INV-002',
    hubId: 'BR-COK',
    sku: 'DM-75GSM-A4',
    onHandReams: 620,
    maxCapacityReams: 5000,
    reorderLeadTimeDays: 4,
    defaultSupplierId: 'SUP-TNPL',
    unitCostInr: 255,
    baseDailyDemand: 245,
    trendPctOver30d: 26, // upward trend + delayed SHP-1005
  },
  // At-risk branch inventories sensitive to modest demand surges
  {
    id: 'INV-003',
    hubId: 'BR-HBL',
    sku: 'DM-120GSM-A3',
    onHandReams: 540,
    maxCapacityReams: 2500,
    reorderLeadTimeDays: 3,
    defaultSupplierId: 'SUP-BILT',
    unitCostInr: 465,
    baseDailyDemand: 125,
    trendPctOver30d: 10,
  },
  {
    id: 'INV-004',
    hubId: 'BR-WFD',
    sku: 'DM-RCY-A4',
    onHandReams: 980,
    maxCapacityReams: 4000,
    reorderLeadTimeDays: 2,
    defaultSupplierId: 'SUP-GVR',
    unitCostInr: 295,
    baseDailyDemand: 215,
    trendPctOver30d: 32, // upward trend on recycled A4
  },
  {
    id: 'INV-005',
    hubId: 'BR-HYD',
    sku: 'DM-RCY-A4',
    onHandReams: 1350,
    maxCapacityReams: 4500,
    reorderLeadTimeDays: 3,
    defaultSupplierId: 'SUP-GVR',
    unitCostInr: 295,
    baseDailyDemand: 255,
    trendPctOver30d: 28, // upward trend on recycled A4
  },
  // Comfortably healthy branch & upstream warehouse hubs
  {
    id: 'INV-006',
    hubId: 'BR-CHN',
    sku: 'DM-75GSM-A4',
    onHandReams: 3400,
    maxCapacityReams: 6000,
    reorderLeadTimeDays: 2,
    defaultSupplierId: 'SUP-TNPL',
    unitCostInr: 250,
    baseDailyDemand: 220,
    trendPctOver30d: 4,
  },
  {
    id: 'INV-007',
    hubId: 'BR-MYS',
    sku: 'DM-80GSM-A4',
    onHandReams: 2100,
    maxCapacityReams: 3500,
    reorderLeadTimeDays: 2,
    defaultSupplierId: 'SUP-WCP',
    unitCostInr: 310,
    baseDailyDemand: 115,
    trendPctOver30d: 2,
  },
  {
    id: 'INV-008',
    hubId: 'WH-BLR',
    sku: 'DM-75GSM-A4',
    onHandReams: 9200,
    maxCapacityReams: 12000,
    reorderLeadTimeDays: 2,
    defaultSupplierId: 'SUP-TNPL',
    unitCostInr: 245,
    baseDailyDemand: 410,
    trendPctOver30d: 6,
  },
  {
    id: 'INV-009',
    hubId: 'WH-BLR',
    sku: 'DM-RCY-A4',
    onHandReams: 7400,
    maxCapacityReams: 10000,
    reorderLeadTimeDays: 2,
    defaultSupplierId: 'SUP-GVR',
    unitCostInr: 285,
    baseDailyDemand: 305,
    trendPctOver30d: 18,
  },
  {
    id: 'INV-010',
    hubId: 'WH-BLR',
    sku: 'DM-120GSM-A3',
    onHandReams: 4800,
    maxCapacityReams: 6500,
    reorderLeadTimeDays: 3,
    defaultSupplierId: 'SUP-BILT',
    unitCostInr: 455,
    baseDailyDemand: 160,
    trendPctOver30d: 5,
  },
  {
    id: 'INV-011',
    hubId: 'WH-CHN',
    sku: 'DM-80GSM-A4',
    onHandReams: 6800,
    maxCapacityReams: 9000,
    reorderLeadTimeDays: 2,
    defaultSupplierId: 'SUP-TNPL',
    unitCostInr: 305,
    baseDailyDemand: 205,
    trendPctOver30d: 3,
  },
  {
    id: 'INV-012',
    hubId: 'WH-MUM',
    sku: 'DM-90GSM-LGL',
    onHandReams: 6200,
    maxCapacityReams: 8500,
    reorderLeadTimeDays: 3,
    defaultSupplierId: 'SUP-BILT',
    unitCostInr: 380,
    baseDailyDemand: 185,
    trendPctOver30d: 4,
  },
]

function addDaysIsoDate(anchorYmd: string, deltaDays: number): string {
  const baseMs = Date.parse(`${anchorYmd}T00:00:00.000Z`)
  const target = new Date(baseMs + deltaDays * 86_400_000)
  return target.toISOString().slice(0, 10)
}

function deterministicJitter(key: string, dayIdx: number): number {
  let hash = 2166136261
  const input = `${key}:${dayIdx}`
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  // Deterministic factor in [0.92, 1.08]
  return 0.92 + ((hash >>> 0) % 17) * 0.01
}

export function createInitialInventory(): InventoryItem[] {
  return INVENTORY_SPECS.map((spec) => {
    const product = getProductLabel(spec.sku)
    return {
      id: spec.id,
      hubId: spec.hubId,
      hubName: getHubLabel(spec.hubId),
      sku: spec.sku,
      productName: product.name,
      isRecycled: product.isRecycled,
      onHandReams: spec.onHandReams,
      maxCapacityReams: spec.maxCapacityReams,
      reorderLeadTimeDays: spec.reorderLeadTimeDays,
      defaultSupplierId: spec.defaultSupplierId,
      supplierName: getSupplierLabel(spec.defaultSupplierId),
      unitCostInr: spec.unitCostInr,
      updatedAt: SEED_UPDATED_AT,
    }
  })
}

/**
 * Generates 30 consecutive days of deterministic daily consumption per seeded hub × SKU,
 * ending on SEED_ANCHOR_DATE with realistic weekday/weekend variation and upward trends.
 */
export function createInitialDemandHistory(): DemandDay[] {
  const rows: DemandDay[] = []

  for (const spec of INVENTORY_SPECS) {
    for (let i = 0; i < DEMAND_WINDOW_DAYS; i++) {
      const daysFromAnchor = i - (DEMAND_WINDOW_DAYS - 1) // -29 .. 0
      const date = addDaysIsoDate(SEED_ANCHOR_DATE, daysFromAnchor)
      const dayOfWeek = new Date(`${date}T00:00:00.000Z`).getUTCDay()

      // Realistic commercial paper demand curve by day of week (Sun=0 .. Sat=6)
      const weekdayFactor =
        dayOfWeek === 0
          ? 0.52
          : dayOfWeek === 6
            ? 0.78
            : dayOfWeek === 1 || dayOfWeek === 4
              ? 1.12
              : 1.05

      // Linear trend multiplier across the 30-day window
      const progressFrac = i / (DEMAND_WINDOW_DAYS - 1)
      const trendMultiplier =
        1 + ((spec.trendPctOver30d / 100) * (progressFrac - 0.5))

      const jitter = deterministicJitter(spec.id, i)
      const consumedReams = Math.max(
        10,
        Math.round(spec.baseDailyDemand * weekdayFactor * trendMultiplier * jitter),
      )

      rows.push({
        date,
        hubId: spec.hubId,
        sku: spec.sku,
        consumedReams,
      })
    }
  }

  return rows
}

export function createInitialRestockOrders(): RestockOrder[] {
  return []
}

export function createInitialSimulationState(): SimulationState {
  return {
    simulatedDayOffset: 0,
    demandSurgePercent: 0,
  }
}

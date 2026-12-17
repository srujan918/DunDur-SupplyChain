import type { Location, PaperSku, Supplier } from './types'

export const WAREHOUSES: Location[] = [
  { id: 'WH-BLR', name: 'Bengaluru DC', city: 'Bengaluru, KA' },
  { id: 'WH-CHN', name: 'Chennai Depot', city: 'Chennai, TN' },
  { id: 'WH-MUM', name: 'Mumbai DC', city: 'Mumbai, MH' },
]

export const BRANCHES: Location[] = [
  { id: 'BR-CHN', name: 'Chennai', city: 'Chennai, TN' },
  { id: 'BR-HYD', name: 'Hyderabad', city: 'Hyderabad, TS' },
  { id: 'BR-MYS', name: 'Mysuru', city: 'Mysuru, KA' },
  { id: 'BR-HBL', name: 'Hubballi', city: 'Hubballi, KA' },
  { id: 'BR-COK', name: 'Kochi', city: 'Kochi, KL' },
  { id: 'BR-PUN', name: 'Pune', city: 'Pune, MH' },
  { id: 'BR-WFD', name: 'Whitefield', city: 'Bengaluru, KA' },
]

export const SUPPLIERS: Supplier[] = [
  { id: 'SUP-TNPL', name: 'TNPL Karur Mill', recycledPct: 65 },
  { id: 'SUP-WCP', name: 'West Coast Paper (Dandeli)', recycledPct: 25 },
  { id: 'SUP-BILT', name: 'BILT Graphic Paper', recycledPct: 20 },
  { id: 'SUP-GVR', name: 'Deccan Recycled Fiber', recycledPct: 100 },
]

export const CARRIERS = ['Delhivery Freight', 'Blue Dart Surface', 'TCI Express', 'Rivigo Linehaul']

export const PAPER_SKUS: PaperSku[] = [
  { id: 'DM-75GSM-A4', label: '75gsm Copier A4, Bright' },
  { id: 'DM-80GSM-A4', label: '80gsm Executive A4, White' },
  { id: 'DM-RCY-A4', label: '100% Recycled A4, Natural' },
  { id: 'DM-120GSM-A3', label: '120gsm Art Card A3' },
  { id: 'DM-90GSM-LGL', label: '90gsm Legal Bond, Cream' },
]

export const SKUS = PAPER_SKUS

export const CHECKPOINTS = [
  { at: 0, label: 'Origin dock' },
  { at: 10, label: 'Linehaul departed' },
  { at: 35, label: 'Highway toll plaza' },
  { at: 60, label: 'Regional cross-dock' },
  { at: 85, label: 'Out for final mile' },
  { at: 100, label: 'Received at branch' },
]

const KG_PER_REAM = 2.3
const KG_CO2_PER_TONNE_KM = 0.105

export function checkpointFor(progress: number) {
  let label = CHECKPOINTS[0].label
  for (const cp of CHECKPOINTS) if (progress >= cp.at) label = cp.label
  return label
}

export function estimateCo2Kg(reams: number, distanceKm: number) {
  return Math.round(((reams * KG_PER_REAM) / 1000) * distanceKm * KG_CO2_PER_TONNE_KM * 10) / 10
}

export const lookup = {
  warehouse: (id: string) => WAREHOUSES.find((w) => w.id === id),
  branch: (id: string) => BRANCHES.find((b) => b.id === id),
  supplier: (id: string) => SUPPLIERS.find((s) => s.id === id),
}

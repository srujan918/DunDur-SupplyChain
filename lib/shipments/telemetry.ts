import type { Shipment } from './types'

/** Schematic lon/lat for each Indian hub, keyed by warehouse or branch id. */
const COORDS: Record<string, [lon: number, lat: number]> = {
  'WH-BLR': [77.5946, 12.9716],
  'BR-WFD': [77.7499, 12.9698],
  'WH-CHN': [80.2707, 13.0827],
  'BR-CHN': [80.2707, 13.0827],
  'WH-MUM': [72.8777, 19.076],
  'BR-PUN': [73.8567, 18.5204],
  'BR-HYD': [78.4867, 17.385],
  'BR-MYS': [76.6394, 12.2958],
  'BR-HBL': [75.124, 15.3647],
  'BR-COK': [76.2673, 9.9312],
}

const BOUNDS = { west: 71.5, east: 81.8, south: 9.0, north: 20.2 }

export interface Point {
  x: number
  y: number
}

export function projectCoord(lon: number, lat: number): Point {
  return {
    x: ((lon - BOUNDS.west) / (BOUNDS.east - BOUNDS.west)) * 100,
    y: ((BOUNDS.north - lat) / (BOUNDS.north - BOUNDS.south)) * 100,
  }
}

export function project(nodeId: string): Point {
  const [lon, lat] = COORDS[nodeId] ?? [77.5946, 12.9716]
  return projectCoord(lon, lat)
}

export const HUBS = [
  { id: 'WH-MUM', label: 'Mumbai' },
  { id: 'BR-PUN', label: 'Pune' },
  { id: 'BR-HBL', label: 'Hubballi' },
  { id: 'BR-HYD', label: 'Hyderabad' },
  { id: 'WH-BLR', label: 'Bengaluru' },
  { id: 'BR-MYS', label: 'Mysuru' },
  { id: 'BR-CHN', label: 'Chennai' },
  { id: 'BR-COK', label: 'Kochi' },
].map((h) => ({ ...h, ...project(h.id) }))

export const ROAD_SEGMENTS: [string, string][] = [
  ['WH-MUM', 'BR-PUN'],
  ['BR-PUN', 'BR-HBL'],
  ['BR-HBL', 'WH-BLR'],
  ['WH-BLR', 'BR-HYD'],
  ['BR-PUN', 'BR-HYD'],
  ['WH-BLR', 'BR-MYS'],
  ['WH-BLR', 'BR-CHN'],
  ['BR-HYD', 'BR-CHN'],
  ['BR-MYS', 'BR-COK'],
  ['BR-CHN', 'BR-COK'],
]

export function routeOf(s: Shipment) {
  const from = project(s.originWarehouseId)
  const to = project(s.destinationBranchId)
  if (typeof s.currentLng === 'number' && typeof s.currentLat === 'number') {
    return { from, to, at: projectCoord(s.currentLng, s.currentLat) }
  }
  const t = s.progress / 100
  return { from, to, at: { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t } }
}

function seed(id: string) {
  let h = 0
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return h
}

export const MAX_KMH = 120

/** Returns shipment speed in KM/H, preferring backend speedKmh when present. */
export function speedKmh(s: Shipment, tick: number) {
  if (typeof s.speedKmh === 'number' && Number.isFinite(s.speedKmh)) {
    return Math.round(s.speedKmh)
  }
  const h = seed(s.id)
  const wobble = (Math.floor(tick / 3000) + h) % 6
  if (s.status === 'IN_TRANSIT') return 62 + (h % 14) + wobble - 2
  if (s.status === 'DELAYED') return 18 + (h % 9) + wobble
  return 0
}

export const isEnRoute = (s: Shipment) => s.status === 'IN_TRANSIT' || s.status === 'DELAYED'

import { lookup } from '@/lib/shipments/reference'

export type LngLat = [number, number]

export interface RoutePosition {
  lng: number
  lat: number
  bearing: number
}

export interface RouteStop {
  id: string
  label: string
  kind: 'origin' | 'checkpoint' | 'destination'
  progress: number
  lng: number
  lat: number
}

export interface NextStopInfo {
  stop: RouteStop
  remainingKm: number
}

export interface CorridorDefinition {
  key: string
  highway: string
  originId: string
  destinationId: string
  waypoints: LngLat[]
  checkpoints: string[]
}

/**
 * Canonical [lng, lat] coordinates for Dunder Mifflin India warehouses and regional branches.
 */
export const LOCATION_COORDS: Record<string, LngLat> = {
  'WH-BLR': [77.5946, 12.9716], // Bengaluru DC
  'WH-CHN': [80.2707, 13.0827], // Chennai Depot
  'WH-MUM': [72.8777, 19.076], // Mumbai DC
  'BR-CHN': [80.2707, 13.0827], // Chennai
  'BR-HYD': [78.4867, 17.385], // Hyderabad
  'BR-MYS': [76.6394, 12.2958], // Mysuru
  'BR-HBL': [75.124, 15.3647], // Hubballi
  'BR-COK': [76.2673, 9.9312], // Kochi
  'BR-PUN': [73.8567, 18.5204], // Pune
  'BR-WFD': [77.7499, 12.9698], // Whitefield, Bengaluru
}

/**
 * Real Indian National Highway / Expressway corridor polylines ([lng, lat]).
 */
export const INDIAN_CORRIDORS: CorridorDefinition[] = [
  {
    key: 'WH-BLR->BR-CHN',
    highway: 'NH-48 / NH-44',
    originId: 'WH-BLR',
    destinationId: 'BR-CHN',
    waypoints: [
      [77.5946, 12.9716], // Bengaluru DC
      [77.8253, 12.7409], // Hosur, TN
      [78.2138, 12.5186], // Krishnagiri (NH-48)
      [79.1325, 12.9165], // Vellore
      [79.9419, 12.9692], // Sriperumbudur
      [80.2707, 13.0827], // Chennai Branch
    ],
    checkpoints: [
      'Bengaluru DC Dispatch Bay',
      'Attibele / Hosur Border Plaza',
      'Krishnagiri NH-48 Interchange',
      'Vellore Regional Cross-Dock',
      'Sriperumbudur Freight Gate',
      'Chennai Branch Receiving',
    ],
  },
  {
    key: 'WH-BLR->BR-HYD',
    highway: 'NH-44',
    originId: 'WH-BLR',
    destinationId: 'BR-HYD',
    waypoints: [
      [77.5946, 12.9716], // Bengaluru DC
      [77.7112, 13.2473], // Devanahalli
      [77.6006, 14.6819], // Anantapur
      [78.0373, 15.8281], // Kurnool
      [78.1456, 16.7666], // Jadcherla
      [78.4867, 17.385], // Hyderabad Branch
    ],
    checkpoints: [
      'Bengaluru DC North Gate',
      'Devanahalli NH-44 Toll',
      'Anantapur Highway Hub',
      'Kurnool Tungabhadra Crossing',
      'Jadcherla Logistics Park',
      'Hyderabad Branch Dock',
    ],
  },
  {
    key: 'WH-BLR->BR-MYS',
    highway: 'Bengaluru-Mysuru Expressway (NH-275)',
    originId: 'WH-BLR',
    destinationId: 'BR-MYS',
    waypoints: [
      [77.5946, 12.9716], // Bengaluru DC
      [77.3849, 12.7988], // Bidadi
      [77.2812, 12.715], // Ramanagara
      [77.0439, 12.5842], // Maddur
      [76.8951, 12.5218], // Mandya
      [76.6394, 12.2958], // Mysuru Branch
    ],
    checkpoints: [
      'Bengaluru DC West Bay',
      'Bidadi Expressway Entry',
      'Ramanagara NH-275 Bypass',
      'Maddur Mid-Corridor',
      'Mandya Freight Checkpost',
      'Mysuru Branch Receiving',
    ],
  },
  {
    key: 'WH-BLR->BR-HBL',
    highway: 'NH-48 (Golden Quadrilateral)',
    originId: 'WH-BLR',
    destinationId: 'BR-HBL',
    waypoints: [
      [77.5946, 12.9716], // Bengaluru DC
      [77.101, 13.3379], // Tumakuru
      [76.398, 14.2251], // Chitradurga
      [75.9218, 14.4644], // Davanagere
      [75.4, 14.795], // Haveri
      [75.124, 15.3647], // Hubballi Branch
    ],
    checkpoints: [
      'Bengaluru DC Peenya Gate',
      'Tumakuru NH-48 Plaza',
      'Chitradurga Wind Corridor',
      'Davanagere Cross-Dock',
      'Haveri Highway Weighbridge',
      'Hubballi Branch Depot',
    ],
  },
  {
    key: 'WH-CHN->BR-COK',
    highway: 'NH-48 / NH-544',
    originId: 'WH-CHN',
    destinationId: 'BR-COK',
    waypoints: [
      [80.2707, 13.0827], // Chennai Depot
      [79.1325, 12.9165], // Vellore
      [78.146, 11.6643], // Salem
      [76.9558, 11.0168], // Coimbatore
      [76.6548, 10.7867], // Palakkad
      [76.2144, 10.5276], // Thrissur
      [76.2673, 9.9312], // Kochi Branch
    ],
    checkpoints: [
      'Chennai Depot Loading Bay',
      'Vellore NH-48 Corridor',
      'Salem Junction NH-544',
      'Coimbatore L&T Bypass',
      'Walayar / Palakkad Checkpost',
      'Thrissur Paliyekkara Toll',
      'Kochi Branch Port Dock',
    ],
  },
  {
    key: 'WH-MUM->BR-PUN',
    highway: 'Mumbai-Pune Expressway',
    originId: 'WH-MUM',
    destinationId: 'BR-PUN',
    waypoints: [
      [72.8777, 19.076], // Mumbai DC
      [73.1175, 18.9894], // Panvel
      [73.2855, 18.829], // Khalapur Toll
      [73.4091, 18.7557], // Lonavala Ghat
      [73.6758, 18.7376], // Talegaon
      [73.8567, 18.5204], // Pune Branch
    ],
    checkpoints: [
      'Mumbai DC Bhiwandi Dock',
      'Panvel Expressway Zero Point',
      'Khalapur Toll Plaza',
      'Khandala / Lonavala Ghat',
      'Talegaon Industrial Gate',
      'Pune Branch Receiving',
    ],
  },
  {
    key: 'WH-BLR->BR-WFD',
    highway: 'Bengaluru ORR / Whitefield Corridor',
    originId: 'WH-BLR',
    destinationId: 'BR-WFD',
    waypoints: [
      [77.5946, 12.9716], // Bengaluru DC
      [77.6412, 12.9719], // Indiranagar
      [77.6974, 12.9968], // KR Puram
      [77.7499, 12.9698], // Whitefield Branch
    ],
    checkpoints: [
      'Bengaluru DC City Dock',
      'Domlur / Indiranagar Ring',
      'KR Puram Cable Bridge',
      'Whitefield ITPL Branch',
    ],
  },
  {
    key: 'WH-CHN->BR-CHN',
    highway: 'Chennai Inner Freight Loop',
    originId: 'WH-CHN',
    destinationId: 'BR-CHN',
    waypoints: [
      [80.2707, 13.0827], // Chennai Depot
      [80.209, 13.085], // Anna Nagar
      [80.1636, 13.1143], // Ambattur Industrial Estate
      [80.2206, 13.0067], // Guindy
      [80.2707, 13.0827], // Chennai Branch
    ],
    checkpoints: [
      'Chennai Depot Dispatch',
      'Anna Nagar West Ring',
      'Ambattur Industrial Hub',
      'Guindy Freight Terminal',
      'Chennai Branch Receiving',
    ],
  },
  {
    key: 'WH-MUM->BR-HBL',
    highway: 'NH-48 (Mumbai-Pune-Hubballi)',
    originId: 'WH-MUM',
    destinationId: 'BR-HBL',
    waypoints: [
      [72.8777, 19.076], // Mumbai DC
      [73.8567, 18.5204], // Pune
      [74.0009, 17.6805], // Satara
      [74.2433, 16.705], // Kolhapur
      [74.4977, 15.8497], // Belagavi
      [75.124, 15.3647], // Hubballi Branch
    ],
    checkpoints: [
      'Mumbai DC Dispatch',
      'Pune NH-48 Bypass',
      'Satara Highway Plaza',
      'Kolhapur Border Gate',
      'Belagavi Suvarna Corridor',
      'Hubballi Branch Depot',
    ],
  },
  {
    key: 'WH-CHN->BR-HYD',
    highway: 'NH-16 / NH-65',
    originId: 'WH-CHN',
    destinationId: 'BR-HYD',
    waypoints: [
      [80.2707, 13.0827], // Chennai Depot
      [79.9865, 14.4426], // Nellore
      [80.0499, 15.5057], // Ongole
      [80.648, 16.5062], // Vijayawada
      [79.6239, 17.1415], // Suryapet
      [78.4867, 17.385], // Hyderabad Branch
    ],
    checkpoints: [
      'Chennai Depot North Gate',
      'Nellore NH-16 Plaza',
      'Ongole Freight Stop',
      'Vijayawada Krishna Bridge',
      'Suryapet NH-65 Junction',
      'Hyderabad Branch Dock',
    ],
  },
]

const CORRIDOR_MAP = new Map<string, CorridorDefinition>(
  INDIAN_CORRIDORS.map((c) => [c.key, c]),
)

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180
}

function toDegrees(rad: number): number {
  return (rad * 180) / Math.PI
}

export function haversineKm(a: LngLat, b: LngLat): number {
  const earthRadiusKm = 6371
  const dLat = toRadians(b[1] - a[1])
  const dLng = toRadians(b[0] - a[0])
  const lat1 = toRadians(a[1])
  const lat2 = toRadians(b[1])

  const sinLat = Math.sin(dLat / 2)
  const sinLng = Math.sin(dLng / 2)
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng
  return 2 * earthRadiusKm * Math.asin(Math.min(1, Math.sqrt(h)))
}

export function computeBearing(a: LngLat, b: LngLat): number {
  if (a[0] === b[0] && a[1] === b[1]) return 0
  const lat1 = toRadians(a[1])
  const lat2 = toRadians(b[1])
  const dLng = toRadians(b[0] - a[0])
  const y = Math.sin(dLng) * Math.cos(lat2)
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng)
  const rawDeg = toDegrees(Math.atan2(y, x))
  return Number((((rawDeg % 360) + 360) % 360).toFixed(1))
}

function normalizeId(id: string): string {
  return id.trim().toUpperCase()
}

function resolveCoord(id: string): LngLat {
  const key = normalizeId(id)
  return LOCATION_COORDS[key] ?? LOCATION_COORDS['WH-BLR']
}

export function getCorridorWaypoints(originId: string, destId: string): LngLat[] {
  const key = `${normalizeId(originId)}->${normalizeId(destId)}`
  const match = CORRIDOR_MAP.get(key)
  if (match) return match.waypoints

  const start = resolveCoord(originId)
  const end = resolveCoord(destId)
  if (start[0] === end[0] && start[1] === end[1]) {
    return [
      start,
      [Number((start[0] + 0.04).toFixed(4)), Number((start[1] + 0.02).toFixed(4))],
      [Number((start[0] - 0.02).toFixed(4)), Number((start[1] - 0.02).toFixed(4))],
      end,
    ]
  }

  const mid: LngLat = [
    Number(((start[0] + end[0]) / 2 + 0.08).toFixed(4)),
    Number(((start[1] + end[1]) / 2).toFixed(4)),
  ]
  return [start, mid, end]
}

export function getRouteDistanceKm(originId: string, destId: string): number {
  const waypoints = getCorridorWaypoints(originId, destId)
  let total = 0
  for (let i = 0; i < waypoints.length - 1; i++) {
    total += haversineKm(waypoints[i], waypoints[i + 1])
  }
  return Math.max(1, Math.round(total))
}

export function getCheckpointForProgress(
  originId: string,
  destId: string,
  progress: number,
): string {
  const clamped = Math.max(0, Math.min(100, progress))
  const key = `${normalizeId(originId)}->${normalizeId(destId)}`
  const corridor = CORRIDOR_MAP.get(key)

  if (corridor && corridor.checkpoints.length > 0) {
    if (clamped >= 100) {
      return corridor.checkpoints[corridor.checkpoints.length - 1]
    }
    const idx = Math.min(
      corridor.checkpoints.length - 1,
      Math.floor((clamped / 100) * (corridor.checkpoints.length - 1)),
    )
    return corridor.checkpoints[idx]
  }

  if (clamped <= 0) return 'Origin dock'
  if (clamped < 25) return 'Linehaul departed'
  if (clamped < 55) return 'Highway toll plaza'
  if (clamped < 85) return 'Regional cross-dock'
  if (clamped < 100) return 'Out for final mile'
  return 'Received at branch'
}

/**
 * Interpolates [lng, lat] and forward bearing (degrees) along an Indian highway corridor.
 */
export function interpolateRoutePosition(
  originId: string,
  destId: string,
  progress: number,
): RoutePosition {
  const waypoints = getCorridorWaypoints(originId, destId)
  const clamped = Math.max(0, Math.min(100, Number.isFinite(progress) ? progress : 0))

  if (waypoints.length === 0) return { lng: 77.5946, lat: 12.9716, bearing: 0 }
  if (waypoints.length === 1) return { lng: waypoints[0][0], lat: waypoints[0][1], bearing: 0 }

  const segLengths: number[] = []
  let totalLength = 0
  for (let i = 0; i < waypoints.length - 1; i++) {
    const len = haversineKm(waypoints[i], waypoints[i + 1])
    segLengths.push(len)
    totalLength += len
  }

  if (totalLength === 0) return { lng: waypoints[0][0], lat: waypoints[0][1], bearing: 0 }

  if (clamped === 0) {
    return {
      lng: Number(waypoints[0][0].toFixed(5)),
      lat: Number(waypoints[0][1].toFixed(5)),
      bearing: computeBearing(waypoints[0], waypoints[1]),
    }
  }

  if (clamped === 100) {
    const last = waypoints.length - 1
    return {
      lng: Number(waypoints[last][0].toFixed(5)),
      lat: Number(waypoints[last][1].toFixed(5)),
      bearing: computeBearing(waypoints[last - 1], waypoints[last]),
    }
  }

  const target = (clamped / 100) * totalLength
  let traversed = 0
  for (let i = 0; i < segLengths.length; i++) {
    const segLen = segLengths[i]
    if (traversed + segLen >= target || i === segLengths.length - 1) {
      const start = waypoints[i]
      const end = waypoints[i + 1]
      const frac = segLen > 0 ? Math.max(0, Math.min(1, (target - traversed) / segLen)) : 0
      return {
        lng: Number((start[0] + (end[0] - start[0]) * frac).toFixed(5)),
        lat: Number((start[1] + (end[1] - start[1]) * frac).toFixed(5)),
        bearing: computeBearing(start, end),
      }
    }
    traversed += segLen
  }

  const last = waypoints.length - 1
  return {
    lng: Number(waypoints[last][0].toFixed(5)),
    lat: Number(waypoints[last][1].toFixed(5)),
    bearing: computeBearing(waypoints[last - 1], waypoints[last]),
  }
}

function shortenCheckpointLabel(raw: string): string {
  // Trim secondary descriptors while preserving meaningful highway/city names
  return raw
    .replace(/\s*\(.*?\)\s*/g, '')
    .trim()
}

/**
 * Returns 4-5 ordered stops (origin -> highway checkpoints -> destination) along
 * a real Indian highway corridor, with coordinates pulled via polyline interpolation.
 */
export function getRouteStops(originId: string, destId: string): RouteStop[] {
  const originLabel = lookup.warehouse(originId)?.name ?? originId
  const destLabel = lookup.branch(destId)?.name ?? destId
  const key = `${normalizeId(originId)}->${normalizeId(destId)}`
  const corridor = CORRIDOR_MAP.get(key)

  if (!corridor || corridor.waypoints.length < 2) {
    const start = interpolateRoutePosition(originId, destId, 0)
    const mid = interpolateRoutePosition(originId, destId, 50)
    const end = interpolateRoutePosition(originId, destId, 100)
    return [
      {
        id: `${key}-stop-0`,
        label: originLabel,
        kind: 'origin',
        progress: 0,
        lng: start.lng,
        lat: start.lat,
      },
      {
        id: `${key}-stop-1`,
        label: 'Highway Cross-Dock',
        kind: 'checkpoint',
        progress: 50,
        lng: mid.lng,
        lat: mid.lat,
      },
      {
        id: `${key}-stop-2`,
        label: destLabel,
        kind: 'destination',
        progress: 100,
        lng: end.lng,
        lat: end.lat,
      },
    ]
  }

  const pts = corridor.waypoints
  const cumKm: number[] = [0]
  for (let i = 0; i < pts.length - 1; i++) {
    cumKm.push(cumKm[i] + haversineKm(pts[i], pts[i + 1]))
  }
  const totalKm = cumKm[cumKm.length - 1] || 1

  // Select 4-5 ordered indices cleanly spaced along the corridor
  let indices: number[]
  if (pts.length <= 5) {
    indices = pts.map((_, idx) => idx)
  } else {
    const lastIdx = pts.length - 1
    indices = [
      0,
      Math.max(1, Math.round(lastIdx * 0.25)),
      Math.round(lastIdx * 0.5),
      Math.min(lastIdx - 1, Math.round(lastIdx * 0.75)),
      lastIdx,
    ]
    // Deduplicate in case rounding collides
    indices = Array.from(new Set(indices)).sort((a, b) => a - b)
  }

  return indices.map((wpIdx, stopIdx) => {
    const isOrigin = stopIdx === 0
    const isDest = stopIdx === indices.length - 1
    const progress = isOrigin
      ? 0
      : isDest
        ? 100
        : Math.max(1, Math.min(99, Math.round((cumKm[wpIdx] / totalKm) * 100)))

    const pos = interpolateRoutePosition(originId, destId, progress)
    const rawCp = corridor.checkpoints[wpIdx] ?? `Checkpoint ${stopIdx}`
    const label = isOrigin
      ? originLabel
      : isDest
        ? destLabel
        : shortenCheckpointLabel(rawCp)

    return {
      id: `${corridor.key}-stop-${stopIdx}`,
      label,
      kind: isOrigin ? 'origin' : isDest ? 'destination' : 'checkpoint',
      progress,
      lng: pos.lng,
      lat: pos.lat,
    }
  })
}

/**
 * Returns the next unreached corridor stop and estimated remaining km, or null when >= 100%.
 */
export function getNextStop(
  originId: string,
  destId: string,
  progress: number,
  distanceKm: number,
): NextStopInfo | null {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(progress) ? progress : 0))
  if (clamped >= 100) return null

  const stops = getRouteStops(originId, destId)
  if (stops.length === 0) return null

  const next = stops.find((stop) => stop.progress > clamped) ?? stops[stops.length - 1]
  const remainingKm = Math.max(
    1,
    Math.round(((next.progress - clamped) / 100) * Math.max(1, distanceKm)),
  )

  return { stop: next, remainingKm }
}

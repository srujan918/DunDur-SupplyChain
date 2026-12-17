import {
  LOCATION_COORDS,
  getCorridorWaypoints,
  type LngLat,
} from '@/lib/routes'

interface OsrmRouteResponse {
  code?: string
  routes?: Array<{
    geometry?: {
      type?: string
      coordinates?: LngLat[]
    }
  }>
}

const routeCache = new Map<string, LngLat[]>()
const inFlightCache = new Map<string, Promise<LngLat[]>>()

function coordKey(a: LngLat, b: LngLat): string {
  return `${a[0].toFixed(4)},${a[1].toFixed(4)}->${b[0].toFixed(4)},${b[1].toFixed(4)}`
}

function findLocationIdByCoord(coord: LngLat): string | null {
  for (const [id, known] of Object.entries(LOCATION_COORDS)) {
    if (
      Math.abs(known[0] - coord[0]) < 0.005 &&
      Math.abs(known[1] - coord[1]) < 0.005
    ) {
      return id
    }
  }
  return null
}

function fallbackWaypointsForCoords(originLngLat: LngLat, destLngLat: LngLat): LngLat[] {
  const originId = findLocationIdByCoord(originLngLat)
  const destId = findLocationIdByCoord(destLngLat)
  if (originId && destId) {
    return getCorridorWaypoints(originId, destId)
  }
  if (
    Math.abs(originLngLat[0] - destLngLat[0]) < 1e-4 &&
    Math.abs(originLngLat[1] - destLngLat[1]) < 1e-4
  ) {
    return [
      originLngLat,
      [Number((originLngLat[0] + 0.04).toFixed(4)), Number((originLngLat[1] + 0.02).toFixed(4))],
      [Number((originLngLat[0] - 0.02).toFixed(4)), Number((originLngLat[1] - 0.02).toFixed(4))],
      destLngLat,
    ]
  }
  return [originLngLat, destLngLat]
}

/**
 * Fetches road-snapped driving geometry from the public OSRM API,
 * caches results in memory by origin->dest key, and falls back to
 * local Indian highway waypoints from lib/routes.ts if offline or rate-limited.
 */
export async function fetchOsrmRoute(
  originLngLat: [number, number],
  destLngLat: [number, number],
): Promise<[number, number][]> {
  const key = coordKey(originLngLat, destLngLat)

  const cached = routeCache.get(key)
  if (cached) return cached

  const pending = inFlightCache.get(key)
  if (pending) return pending

  const fallback = fallbackWaypointsForCoords(originLngLat, destLngLat)

  // Intra-city identical anchor coordinates (e.g. WH-CHN -> BR-CHN): use curated local loop
  if (
    Math.abs(originLngLat[0] - destLngLat[0]) < 0.002 &&
    Math.abs(originLngLat[1] - destLngLat[1]) < 0.002
  ) {
    routeCache.set(key, fallback)
    return fallback
  }

  const requestPromise = (async (): Promise<LngLat[]> => {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 5000)

    try {
      const url = `https://router.project-osrm.org/route/v1/driving/${originLngLat[0]},${originLngLat[1]};${destLngLat[0]},${destLngLat[1]}?overview=full&geometries=geojson`
      const res = await fetch(url, { signal: controller.signal })
      if (!res.ok) {
        routeCache.set(key, fallback)
        return fallback
      }

      const data = (await res.json()) as OsrmRouteResponse
      const coords = data.routes?.[0]?.geometry?.coordinates
      if (data.code === 'Ok' && Array.isArray(coords) && coords.length >= 2) {
        routeCache.set(key, coords)
        return coords
      }

      routeCache.set(key, fallback)
      return fallback
    } catch {
      routeCache.set(key, fallback)
      return fallback
    } finally {
      clearTimeout(timer)
      inFlightCache.delete(key)
    }
  })()

  inFlightCache.set(key, requestPromise)
  return requestPromise
}

/**
 * Convenience wrapper resolving warehouse/branch IDs to real road-snapped Indian coordinates.
 */
export async function fetchCorridorRoute(
  originId: string,
  destId: string,
): Promise<[number, number][]> {
  const originCoord = LOCATION_COORDS[originId.trim().toUpperCase()]
  const destCoord = LOCATION_COORDS[destId.trim().toUpperCase()]
  if (!originCoord || !destCoord) {
    return getCorridorWaypoints(originId, destId)
  }
  if (originCoord[0] === destCoord[0] && originCoord[1] === destCoord[1]) {
    return getCorridorWaypoints(originId, destId)
  }
  return fetchOsrmRoute(originCoord, destCoord)
}

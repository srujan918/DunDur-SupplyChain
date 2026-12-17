'use client'

import * as maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { useCallback, useEffect, useRef, useState } from 'react'
import { fetchCorridorRoute } from '@/lib/osrm'
import { formatShipmentNumber, getHubLabel } from '@/lib/labels'
import {
  getCorridorWaypoints,
  getRouteStops,
  interpolateRoutePosition,
  type RouteStop,
} from '@/lib/routes'
import { STATUS_META } from '@/lib/shipments/format'
import { isEnRoute, speedKmh } from '@/lib/shipments/telemetry'
import type { Shipment } from '@/lib/shipments/types'
import { cn } from '@/lib/utils'
import { StatusDot } from '../status-dot'

const OSM_DESATURATED_STYLE: maplibregl.StyleSpecification = {
  version: 8,
  sources: {
    'osm-tiles': {
      type: 'raster',
      tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      tileSize: 256,
      attribution: '&copy; OpenStreetMap contributors',
    },
  },
  layers: [
    {
      id: 'osm-tiles-layer',
      type: 'raster',
      source: 'osm-tiles',
      minzoom: 0,
      maxzoom: 19,
      paint: {
        'raster-saturation': -0.75,
        'raster-brightness-min': 0.15,
        'raster-contrast': -0.1,
      },
    },
  ],
}

const SOUTH_INDIA_CENTER: [number, number] = [77.5946, 12.9716]
const DEFAULT_ZOOM = 6

const FLEET_NETWORK_SOURCE_ID = 'fleet-network-routes'
const FLEET_NETWORK_LAYER_ID = 'fleet-network-routes-line'

const ROUTE_REMAINING_SOURCE_ID = 'route-remaining-source'
const ROUTE_TRAVELED_SOURCE_ID = 'route-traveled-source'

const ROUTE_REMAINING_CASING_LAYER_ID = 'route-remaining-casing'
const ROUTE_REMAINING_LAYER_ID = 'route-remaining'
const ROUTE_TRAVELED_CASING_LAYER_ID = 'route-traveled-casing'
const ROUTE_TRAVELED_LAYER_ID = 'route-traveled'

const MARKER_HEX: Record<Shipment['status'], string> = {
  DISPATCHED: '#8b8b90',
  IN_TRANSIT: '#2c5a86',
  DELAYED: '#b4761b',
  MISSING: '#a8212b',
  DELIVERED: '#3b7548',
}

const TRAVELED_COLORS: Record<Shipment['status'], { line: string; casing: string }> = {
  DISPATCHED: { line: '#EA580C', casing: '#7C2D12' },
  IN_TRANSIT: { line: '#EA580C', casing: '#7C2D12' },
  DELIVERED: { line: '#EA580C', casing: '#7C2D12' },
  DELAYED: { line: '#D97706', casing: '#78350F' },
  MISSING: { line: '#DC2626', casing: '#7F1D1D' },
}

type CameraMode = 'fit' | 'follow' | 'manual'

interface MarkerEntry {
  marker: maplibregl.Marker
  labelMarker: maplibregl.Marker
  root: HTMLButtonElement
  dot: HTMLSpanElement
  labelRoot: HTMLDivElement
  badge: HTMLSpanElement
  shipment: Shipment
  hovered: boolean
  lng: number
  lat: number
  bearing: number
  animId: number | null
}

interface CheckpointMarkerEntry {
  stop: RouteStop
  marker: maplibregl.Marker
  labelMarker: maplibregl.Marker
  circle: HTMLSpanElement
  labelRoot: HTMLDivElement
}

function resolveShipmentPosition(s: Shipment): { lng: number; lat: number; bearing: number } {
  if (
    typeof s.currentLng === 'number' &&
    Number.isFinite(s.currentLng) &&
    typeof s.currentLat === 'number' &&
    Number.isFinite(s.currentLat)
  ) {
    return {
      lng: s.currentLng,
      lat: s.currentLat,
      bearing: typeof s.bearing === 'number' && Number.isFinite(s.bearing) ? s.bearing : 0,
    }
  }
  return interpolateRoutePosition(s.originWarehouseId, s.destinationBranchId, s.progress)
}

function shortestAngleDelta(fromDeg: number, toDeg: number): number {
  return ((((toDeg - fromDeg) % 360) + 540) % 360) - 180
}

function sameCoord(a: [number, number], b: [number, number]): boolean {
  return Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6
}

/**
 * Splits a [lng, lat] corridor polyline seamlessly at the truck's projected live position
 * so traveled and remaining legs meet with zero gap underneath the marker.
 */
export function splitPolylineAtPoint(
  coords: [number, number][],
  point: [number, number],
  progress: number,
): { traveled: [number, number][]; remaining: [number, number][] } {
  if (coords.length < 2) return { traveled: [], remaining: [] }

  const clamped = Math.max(0, Math.min(100, Number.isFinite(progress) ? progress : 0))
  if (clamped >= 100) return { traveled: coords, remaining: [] }
  if (clamped <= 0) return { traveled: [], remaining: coords }

  let bestSegIdx = 0
  let bestT = 0
  let bestProj: [number, number] = coords[0]
  let bestDistSq = Number.POSITIVE_INFINITY

  for (let i = 0; i < coords.length - 1; i++) {
    const a = coords[i]
    const b = coords[i + 1]
    const cosLat = Math.cos((((a[1] + b[1]) / 2) * Math.PI) / 180)
    const dx = (b[0] - a[0]) * cosLat
    const dy = b[1] - a[1]
    const lenSq = dx * dx + dy * dy

    const t =
      lenSq > 0
        ? Math.max(
            0,
            Math.min(1, ((point[0] - a[0]) * cosLat * dx + (point[1] - a[1]) * dy) / lenSq),
          )
        : 0

    const proj: [number, number] = [
      Number((a[0] + (b[0] - a[0]) * t).toFixed(6)),
      Number((a[1] + (b[1] - a[1]) * t).toFixed(6)),
    ]

    const errX = (point[0] - proj[0]) * cosLat
    const errY = point[1] - proj[1]
    const distSq = errX * errX + errY * errY

    if (distSq < bestDistSq) {
      bestDistSq = distSq
      bestSegIdx = i
      bestT = t
      bestProj = proj
    }
  }

  if (bestSegIdx === 0 && bestT <= 1e-4) {
    return { traveled: [], remaining: coords }
  }
  if (bestSegIdx === coords.length - 2 && bestT >= 1 - 1e-4) {
    return { traveled: coords, remaining: [] }
  }

  const traveledPrefix = coords.slice(0, bestSegIdx + 1)
  if (!sameCoord(traveledPrefix[traveledPrefix.length - 1], bestProj)) {
    traveledPrefix.push(bestProj)
  }

  const remainingSuffix = coords.slice(bestSegIdx + 1)
  if (!sameCoord(bestProj, remainingSuffix[0])) {
    remainingSuffix.unshift(bestProj)
  }

  return {
    traveled: traveledPrefix.length >= 2 ? traveledPrefix : [],
    remaining: remainingSuffix.length >= 2 ? remainingSuffix : [],
  }
}

function createOriginPinElement(originLabel: string): HTMLDivElement {
  const el = document.createElement('div')
  el.style.width = 'max-content'
  el.style.pointerEvents = 'none'
  el.title = originLabel
  el.className = 'w-max inline-flex items-center justify-center pointer-events-none'

  const dot = document.createElement('span')
  dot.className = 'block size-[10px] rounded-full border-2 border-[#FFFFFF] bg-[#475569]'
  el.appendChild(dot)

  return el
}

function createDestinationPinElements(destLabel: string): {
  pinEl: HTMLDivElement
  labelEl: HTMLDivElement
} {
  const pinEl = document.createElement('div')
  pinEl.style.width = 'max-content'
  pinEl.style.pointerEvents = 'none'
  pinEl.className = 'w-max inline-flex items-center justify-center pointer-events-none'

  const ring = document.createElement('span')
  ring.className = 'block size-[12px] rounded-full border-[2.5px] border-[#EA580C] bg-[#FFFFFF]'
  pinEl.appendChild(ring)

  const labelEl = document.createElement('div')
  labelEl.style.width = 'max-content'
  labelEl.style.pointerEvents = 'none'
  labelEl.style.zIndex = '25'
  labelEl.className =
    'w-max inline-flex items-center gap-1 whitespace-nowrap pointer-events-none rounded-[2px] border border-[#EA580C] bg-[#f8f8f7] px-1.5 py-0.5 font-sans text-[10px] font-semibold text-[#EA580C] tabular-nums'
  labelEl.textContent = `DEST • ${destLabel}`

  return { pinEl, labelEl }
}

function createCheckpointPinDom(
  stop: RouteStop,
  passed: boolean,
): { dotBtn: HTMLButtonElement; circle: HTMLSpanElement; labelRoot: HTMLDivElement } {
  const dotBtn = document.createElement('button')
  dotBtn.type = 'button'
  dotBtn.setAttribute('aria-label', `${stop.label} (${stop.progress}%)`)
  dotBtn.className = 'flex size-4 items-center justify-center cursor-pointer focus:outline-none'

  const circle = document.createElement('span')
  circle.className = passed
    ? 'block size-2.5 rounded-full border border-[#f8f8f7] bg-[#EA580C]'
    : 'block size-2.5 rounded-full border-[1.5px] border-[#EA580C] bg-[#f8f8f7]'
  dotBtn.appendChild(circle)

  const labelRoot = document.createElement('div')
  labelRoot.style.width = 'max-content'
  labelRoot.style.pointerEvents = 'none'
  labelRoot.style.display = 'none'
  labelRoot.style.zIndex = '35'
  labelRoot.className =
    'w-max inline-flex items-center gap-1 whitespace-nowrap pointer-events-none rounded-[2px] border border-[#dededa] bg-[#f8f8f7] px-1.5 py-0.5 font-sans text-[10px] font-medium text-[#141416] tabular-nums'
  labelRoot.textContent = `${stop.label} • ${stop.progress}%`

  return { dotBtn, circle, labelRoot }
}

function createMarkerDom(s: Shipment): Pick<MarkerEntry, 'root' | 'dot' | 'labelRoot' | 'badge'> {
  const root = document.createElement('button')
  root.type = 'button'
  root.className =
    'group relative flex items-center justify-center size-7 cursor-pointer focus:outline-none'

  const dot = document.createElement('span')
  dot.className =
    'flex size-6 items-center justify-center rounded-full border-2 border-[#f8f8f7] transition-transform duration-150 group-hover:scale-110'

  // Default 0-deg arrow points straight North (upward) so marker.setRotation(bearing)
  // aligns accurately with compass headings: 0=N, 90=E, 180=S, 270=W.
  const svgNS = 'http://www.w3.org/2000/svg'
  const arrow = document.createElementNS(svgNS, 'svg')
  arrow.setAttribute('viewBox', '0 0 16 16')
  arrow.setAttribute('aria-hidden', 'true')
  arrow.setAttribute('class', 'size-3.5 text-[#f8f8f7]')
  const path = document.createElementNS(svgNS, 'path')
  path.setAttribute('d', 'M8 1.5L13 13.5L8 10.75L3 13.5L8 1.5Z')
  path.setAttribute('fill', 'currentColor')
  arrow.appendChild(path)
  dot.appendChild(arrow)
  root.appendChild(dot)

  const labelRoot = document.createElement('div')
  labelRoot.className = 'w-max inline-flex items-center whitespace-nowrap pointer-events-none'
  labelRoot.style.width = 'max-content'
  labelRoot.style.pointerEvents = 'none'

  const badge = document.createElement('span')
  badge.textContent = formatShipmentNumber(s.id)
  badge.title = s.id
  badge.className =
    'w-max inline-flex items-center whitespace-nowrap pointer-events-none rounded-[2px] border px-1.5 py-0.5 font-sans text-[11px] font-semibold tabular-nums'
  badge.style.width = 'max-content'
  badge.style.pointerEvents = 'none'

  labelRoot.appendChild(badge)

  return { root, dot, labelRoot, badge }
}

function applyMarkerAppearance(entry: MarkerEntry, s: Shipment, selected: boolean) {
  entry.root.setAttribute('aria-pressed', String(selected))
  entry.root.setAttribute(
    'aria-label',
    `${s.id}, ${STATUS_META[s.status].label}, ${Math.round(s.progress)}% complete`,
  )
  entry.root.style.zIndex = selected ? '30' : '10'
  entry.labelRoot.style.zIndex = selected ? '40' : '20'

  const bg = selected ? '#EA580C' : MARKER_HEX[s.status]
  entry.dot.style.backgroundColor = bg
  entry.dot.style.outline = selected ? '2px solid #EA580C' : 'none'
  entry.dot.style.outlineOffset = selected ? '2px' : '0px'
  entry.dot.style.transform = selected ? 'scale(1.12)' : 'scale(1)'

  const visible = selected || entry.hovered
  entry.labelRoot.style.display = visible ? 'inline-flex' : 'none'
  entry.labelRoot.style.width = 'max-content'
  entry.labelRoot.style.pointerEvents = 'none'

  if (selected) {
    entry.badge.className =
      'w-max inline-flex items-center whitespace-nowrap pointer-events-none rounded-[2px] border border-[#EA580C] bg-[#EA580C] px-1.5 py-0.5 font-sans text-[11px] font-semibold text-[#f8f8f7] tabular-nums'
  } else {
    entry.badge.className =
      'w-max inline-flex items-center whitespace-nowrap pointer-events-none rounded-[2px] border border-[#dededa] bg-[#f8f8f7] px-1.5 py-0.5 font-sans text-[11px] font-semibold text-[#141416] tabular-nums'
  }
}

function ensureRouteSourcesAndLayers(map: maplibregl.Map) {
  if (!map.getSource(FLEET_NETWORK_SOURCE_ID)) {
    map.addSource(FLEET_NETWORK_SOURCE_ID, {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] },
    })
  }
  if (!map.getSource(ROUTE_REMAINING_SOURCE_ID)) {
    map.addSource(ROUTE_REMAINING_SOURCE_ID, {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] },
    })
  }
  if (!map.getSource(ROUTE_TRAVELED_SOURCE_ID)) {
    map.addSource(ROUTE_TRAVELED_SOURCE_ID, {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] },
    })
  }

  if (!map.getLayer(FLEET_NETWORK_LAYER_ID)) {
    map.addLayer({
      id: FLEET_NETWORK_LAYER_ID,
      type: 'line',
      source: FLEET_NETWORK_SOURCE_ID,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#64748B',
        'line-width': 1.5,
        'line-opacity': 0.25,
      },
    })
  }

  // Layer stack (bottom to top) above osm-tiles-layer:
  // 1. route-remaining-casing
  if (!map.getLayer(ROUTE_REMAINING_CASING_LAYER_ID)) {
    map.addLayer({
      id: ROUTE_REMAINING_CASING_LAYER_ID,
      type: 'line',
      source: ROUTE_REMAINING_SOURCE_ID,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#FFFFFF',
        'line-width': 7.5,
        'line-opacity': 0.85,
      },
    })
  }

  // 2. route-remaining (upcoming dashed road ahead)
  if (!map.getLayer(ROUTE_REMAINING_LAYER_ID)) {
    map.addLayer({
      id: ROUTE_REMAINING_LAYER_ID,
      type: 'line',
      source: ROUTE_REMAINING_SOURCE_ID,
      layout: { 'line-cap': 'butt', 'line-join': 'round' },
      paint: {
        'line-color': '#C2410C',
        'line-width': 3.5,
        'line-opacity': 0.78,
        'line-dasharray': [2, 1.6],
      },
    })
  }

  // 3. route-traveled-casing
  if (!map.getLayer(ROUTE_TRAVELED_CASING_LAYER_ID)) {
    map.addLayer({
      id: ROUTE_TRAVELED_CASING_LAYER_ID,
      type: 'line',
      source: ROUTE_TRAVELED_SOURCE_ID,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#7C2D12',
        'line-width': 8.5,
        'line-opacity': 0.9,
      },
    })
  }

  // 4. route-traveled (completed road behind truck)
  if (!map.getLayer(ROUTE_TRAVELED_LAYER_ID)) {
    map.addLayer({
      id: ROUTE_TRAVELED_LAYER_ID,
      type: 'line',
      source: ROUTE_TRAVELED_SOURCE_ID,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#EA580C',
        'line-width': 5,
      },
    })
  }
}

interface FleetMapProps {
  shipments: Shipment[]
  selectedId: string | null
  onSelect: (id: string) => void
  loading: boolean
  now: number
  focusStopTarget?: { lngLat: [number, number]; seq: number } | null
}

export function FleetMap({
  shipments,
  selectedId,
  onSelect,
  loading,
  now,
  focusStopTarget,
}: FleetMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<maplibregl.Map | null>(null)
  const styleLoadedRef = useRef(false)
  const [styleReady, setStyleReady] = useState(false)

  const markersRef = useRef<Map<string, MarkerEntry>>(new Map())
  const checkpointPinsRef = useRef<CheckpointMarkerEntry[]>([])
  const hubPinsRef = useRef<{
    origin?: maplibregl.Marker
    dest?: maplibregl.Marker
    destLabel?: maplibregl.Marker
  }>({})
  const routeCacheRef = useRef<Map<string, [number, number][]>>(new Map())
  const routeReqRef = useRef(0)
  const onSelectRef = useRef(onSelect)
  const lastFramedIdRef = useRef<string | null>(null)
  const lastFramedCorridorRef = useRef<string>('')
  const [cameraMode, setCameraMode] = useState<CameraMode>('fit')
  const cameraModeRef = useRef<CameraMode>('fit')

  const updateCameraMode = useCallback((next: CameraMode) => {
    cameraModeRef.current = next
    setCameraMode(next)
  }, [])

  const [corridorRoute, setCorridorRoute] = useState<{
    key: string
    coords: [number, number][]
  }>({ key: '', coords: [] })

  useEffect(() => {
    onSelectRef.current = onSelect
  }, [onSelect])

  const enRoute = shipments.filter(isEnRoute)
  const avgKmh = enRoute.length
    ? Math.round(enRoute.reduce((n, s) => n + speedKmh(s, now), 0) / enRoute.length)
    : 0
  const active = shipments.filter((s) => s.status !== 'DELIVERED')
  const selectedShipment = shipments.find((s) => s.id === selectedId) ?? shipments[0] ?? null
  const activeSelectedIdRef = useRef<string | null>(null)
  activeSelectedIdRef.current = selectedShipment?.id ?? null

  const flyToShipment = useCallback((s: Shipment) => {
    const map = mapRef.current
    if (!map) return
    const pos = resolveShipmentPosition(s)
    map.stop()
    map.flyTo({
      center: [pos.lng, pos.lat],
      zoom: Math.max(map.getZoom(), 7.4),
      pitch: 55,
      bearing: Math.max(-25, Math.min(25, shortestAngleDelta(0, pos.bearing) * 0.2)),
      duration: 850,
      essential: true,
    })
  }, [])

  const fitRouteBounds = useCallback((coords: [number, number][]) => {
    const map = mapRef.current
    if (!map || coords.length === 0) return

    const bounds = new maplibregl.LngLatBounds(coords[0], coords[0])
    for (const c of coords) {
      bounds.extend(c)
    }

    map.stop()
    map.fitBounds(bounds, {
      padding: { top: 80, bottom: 80, left: 230, right: 80 },
      pitch: 40,
      maxZoom: 13.5,
      duration: 750,
      essential: true,
    })
  }, [])

  const handleFitRoute = useCallback(() => {
    if (!selectedShipment) return
    const coords =
      corridorRoute.coords.length >= 2
        ? corridorRoute.coords
        : getCorridorWaypoints(selectedShipment.originWarehouseId, selectedShipment.destinationBranchId)
    updateCameraMode('fit')
    fitRouteBounds(coords)
  }, [corridorRoute.coords, selectedShipment, updateCameraMode, fitRouteBounds])

  const handleFollow = useCallback(() => {
    if (!selectedShipment) return
    updateCameraMode('follow')
    flyToShipment(selectedShipment)
  }, [selectedShipment, flyToShipment, updateCameraMode])

  const panToStop = useCallback(
    (lngLat: [number, number]) => {
      const map = mapRef.current
      if (!map) return
      updateCameraMode('manual')
      map.stop()
      map.easeTo({
        center: lngLat,
        zoom: Math.max(map.getZoom(), 7.8),
        pitch: 50,
        duration: 650,
        essential: true,
      })
    },
    [updateCameraMode],
  )

  // Mount MapLibre GL JS inside #live-nav-map-container
  useEffect(() => {
    const container = containerRef.current
    if (!container || mapRef.current) return

    if (typeof window !== 'undefined') {
      maplibregl.setWorkerUrl('/maplibre-gl-worker.mjs')
    }

    const map = new maplibregl.Map({
      container,
      style: OSM_DESATURATED_STYLE,
      center: SOUTH_INDIA_CENTER,
      zoom: DEFAULT_ZOOM,
      pitch: 45,
      maxPitch: 75,
      attributionControl: false,
    })

    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right')
    map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-left')

    map.on('dragstart', () => {
      if (cameraModeRef.current === 'follow') {
        updateCameraMode('manual')
      }
    })
    map.on('wheel', () => {
      if (cameraModeRef.current === 'follow') {
        updateCameraMode('manual')
      }
    })

    map.on('load', () => {
      ensureRouteSourcesAndLayers(map)
      styleLoadedRef.current = true
      setStyleReady(true)
    })

    const resizeObserver = new ResizeObserver(() => {
      map.resize()
    })
    resizeObserver.observe(container)

    mapRef.current = map
    const markerStore = markersRef.current
    const hubPins = hubPinsRef.current

    return () => {
      resizeObserver.disconnect()
      for (const entry of markerStore.values()) {
        if (entry.animId !== null) cancelAnimationFrame(entry.animId)
        entry.marker.remove()
        entry.labelMarker.remove()
      }
      markerStore.clear()
      for (const cp of checkpointPinsRef.current) {
        cp.marker.remove()
        cp.labelMarker.remove()
      }
      checkpointPinsRef.current = []
      hubPins.origin?.remove()
      hubPins.dest?.remove()
      hubPins.destLabel?.remove()
      hubPinsRef.current = {}
      styleLoadedRef.current = false
      setStyleReady(false)
      map.remove()
      mapRef.current = null
    }
  }, [updateCameraMode])

  // Sync subtle all-fleet background network corridors underneath active shipment layers
  useEffect(() => {
    const map = mapRef.current
    if (!map || !styleReady || !styleLoadedRef.current) return

    const source = map.getSource(FLEET_NETWORK_SOURCE_ID) as maplibregl.GeoJSONSource | undefined
    if (!source) return

    if (loading) {
      source.setData({ type: 'FeatureCollection', features: [] })
      return
    }

    const activeSelected = selectedShipment?.id ?? null
    const seenCorridors = new Set<string>()
    const features: Array<{
      type: 'Feature'
      properties: { shipmentId: string }
      geometry: { type: 'LineString'; coordinates: [number, number][] }
    }> = []

    for (const s of shipments) {
      if (s.status === 'DELIVERED' || s.id === activeSelected) continue
      const key = `${s.originWarehouseId}->${s.destinationBranchId}`
      if (seenCorridors.has(key)) continue
      seenCorridors.add(key)
      const coords =
        routeCacheRef.current.get(key) ??
        getCorridorWaypoints(s.originWarehouseId, s.destinationBranchId)
      if (coords.length >= 2) {
        features.push({
          type: 'Feature',
          properties: { shipmentId: s.id },
          geometry: { type: 'LineString', coordinates: coords },
        })
      }
    }

    source.setData({ type: 'FeatureCollection', features })
  }, [shipments, loading, selectedShipment?.id, styleReady])

  // Instant corridor draw + race-safe OSRM road snapping (keyed by origin->dest)
  useEffect(() => {
    const reqId = ++routeReqRef.current

    if (loading || !selectedShipment) {
      setCorridorRoute({ key: '', coords: [] })
      return
    }

    const originId = selectedShipment.originWarehouseId
    const destId = selectedShipment.destinationBranchId
    const key = `${originId}->${destId}`

    const cached = routeCacheRef.current.get(key)
    if (cached && cached.length >= 2) {
      setCorridorRoute({ key, coords: cached })
      return
    }

    let cancelled = false
    const immediateFallback = getCorridorWaypoints(originId, destId)
    setCorridorRoute({ key, coords: immediateFallback })

    void fetchCorridorRoute(originId, destId).then((snappedCoords) => {
      if (
        cancelled ||
        reqId !== routeReqRef.current ||
        !mapRef.current ||
        snappedCoords.length < 2
      ) {
        return
      }
      routeCacheRef.current.set(key, snappedCoords)
      setCorridorRoute({ key, coords: snappedCoords })
    })

    return () => {
      cancelled = true
    }
  }, [
    loading,
    selectedShipment?.originWarehouseId,
    selectedShipment?.destinationBranchId,
  ])

  // Update GeoJSON sources only (zero layer/marker teardown) on telemetry ticks
  useEffect(() => {
    const map = mapRef.current
    if (!map || !styleReady || !styleLoadedRef.current) return

    const setLineSource = (sourceId: string, coords: [number, number][]) => {
      const activeMap = mapRef.current
      if (!activeMap) return
      const source = activeMap.getSource(sourceId) as maplibregl.GeoJSONSource | undefined
      if (!source) return
      if (coords.length < 2) {
        source.setData({ type: 'FeatureCollection', features: [] })
        return
      }
      source.setData({
        type: 'Feature',
        properties: {},
        geometry: { type: 'LineString', coordinates: coords },
      })
    }

    if (loading || !selectedShipment || corridorRoute.coords.length < 2) {
      setLineSource(ROUTE_TRAVELED_SOURCE_ID, [])
      setLineSource(ROUTE_REMAINING_SOURCE_ID, [])
      return
    }

    const pos = resolveShipmentPosition(selectedShipment)
    const { traveled, remaining } = splitPolylineAtPoint(
      corridorRoute.coords,
      [pos.lng, pos.lat],
      selectedShipment.progress,
    )

    setLineSource(ROUTE_TRAVELED_SOURCE_ID, traveled)
    setLineSource(ROUTE_REMAINING_SOURCE_ID, remaining)

    const palette = TRAVELED_COLORS[selectedShipment.status]
    if (map.getLayer(ROUTE_TRAVELED_LAYER_ID)) {
      map.setPaintProperty(ROUTE_TRAVELED_LAYER_ID, 'line-color', palette.line)
    }
    if (map.getLayer(ROUTE_TRAVELED_CASING_LAYER_ID)) {
      map.setPaintProperty(ROUTE_TRAVELED_CASING_LAYER_ID, 'line-color', palette.casing)
    }

    // Update checkpoint pin completion styles in-place without recreating markers
    for (const cp of checkpointPinsRef.current) {
      const passed = selectedShipment.progress >= cp.stop.progress
      cp.circle.className = passed
        ? 'block size-2.5 rounded-full border border-[#f8f8f7] bg-[#EA580C]'
        : 'block size-2.5 rounded-full border-[1.5px] border-[#EA580C] bg-[#f8f8f7]'
    }
  }, [
    loading,
    styleReady,
    corridorRoute,
    selectedShipment?.id,
    selectedShipment?.status,
    selectedShipment?.progress,
    selectedShipment?.currentLng,
    selectedShipment?.currentLat,
  ])

  // Render origin/destination pins and interactive checkpoint markers when corridor changes
  useEffect(() => {
    const map = mapRef.current
    if (!map || !styleReady) return

    const clearHubPins = () => {
      hubPinsRef.current.origin?.remove()
      hubPinsRef.current.dest?.remove()
      hubPinsRef.current.destLabel?.remove()
      hubPinsRef.current = {}
    }

    const clearCheckpointPins = () => {
      for (const cp of checkpointPinsRef.current) {
        cp.marker.remove()
        cp.labelMarker.remove()
      }
      checkpointPinsRef.current = []
    }

    if (loading || !selectedShipment || corridorRoute.coords.length < 2) {
      clearHubPins()
      clearCheckpointPins()
      return
    }

    clearHubPins()
    const startCoord = corridorRoute.coords[0]
    const endCoord = corridorRoute.coords[corridorRoute.coords.length - 1]
    const originName = getHubLabel(selectedShipment.originWarehouseId)
    const destName = getHubLabel(selectedShipment.destinationBranchId)

    const originPin = new maplibregl.Marker({
      element: createOriginPinElement(originName),
      anchor: 'center',
      pitchAlignment: 'viewport',
      rotationAlignment: 'viewport',
    })
      .setLngLat(startCoord)
      .addTo(map)

    const { pinEl, labelEl } = createDestinationPinElements(destName)
    const destPin = new maplibregl.Marker({
      element: pinEl,
      anchor: 'center',
      pitchAlignment: 'viewport',
      rotationAlignment: 'viewport',
    })
      .setLngLat(endCoord)
      .addTo(map)

    const destLabel = new maplibregl.Marker({
      element: labelEl,
      anchor: 'bottom',
      offset: [0, -10],
      pitchAlignment: 'viewport',
      rotationAlignment: 'viewport',
    })
      .setLngLat(endCoord)
      .addTo(map)

    hubPinsRef.current = { origin: originPin, dest: destPin, destLabel }

    clearCheckpointPins()
    const stops = getRouteStops(
      selectedShipment.originWarehouseId,
      selectedShipment.destinationBranchId,
    ).filter((stop) => stop.kind === 'checkpoint')

    checkpointPinsRef.current = stops.map((stop) => {
      const passed = selectedShipment.progress >= stop.progress
      const { dotBtn, circle, labelRoot } = createCheckpointPinDom(stop, passed)

      const cpMarker = new maplibregl.Marker({
        element: dotBtn,
        anchor: 'center',
        pitchAlignment: 'viewport',
        rotationAlignment: 'viewport',
      })
        .setLngLat([stop.lng, stop.lat])
        .addTo(map)

      const cpLabelMarker = new maplibregl.Marker({
        element: labelRoot,
        anchor: 'bottom',
        offset: [0, -10],
        pitchAlignment: 'viewport',
        rotationAlignment: 'viewport',
      })
        .setLngLat([stop.lng, stop.lat])
        .addTo(map)

      const showLabel = (visible: boolean) => {
        labelRoot.style.display = visible ? 'inline-flex' : 'none'
      }

      dotBtn.addEventListener('mouseenter', () => showLabel(true))
      dotBtn.addEventListener('mouseleave', () => showLabel(false))
      dotBtn.addEventListener('focus', () => showLabel(true))
      dotBtn.addEventListener('blur', () => showLabel(false))
      dotBtn.addEventListener('click', (e) => {
        e.stopPropagation()
        panToStop([stop.lng, stop.lat])
      })

      return { stop, marker: cpMarker, labelMarker: cpLabelMarker, circle, labelRoot }
    })
  }, [
    loading,
    styleReady,
    corridorRoute,
    selectedShipment?.originWarehouseId,
    selectedShipment?.destinationBranchId,
    panToStop,
  ])

  // Sync & smoothly interpolate truck markers on each telemetry update
  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    const store = markersRef.current

    if (loading) {
      for (const entry of store.values()) {
        if (entry.animId !== null) cancelAnimationFrame(entry.animId)
        entry.marker.remove()
        entry.labelMarker.remove()
      }
      store.clear()
      return
    }

    const activeIds = new Set(shipments.map((s) => s.id))
    for (const [id, entry] of store.entries()) {
      if (!activeIds.has(id)) {
        if (entry.animId !== null) cancelAnimationFrame(entry.animId)
        entry.marker.remove()
        entry.labelMarker.remove()
        store.delete(id)
      }
    }

    for (const s of shipments) {
      const target = resolveShipmentPosition(s)
      const heading = s.bearing ?? target.bearing
      const isSelected = s.id === (selectedShipment?.id ?? null)
      const existing = store.get(s.id)

      if (!existing) {
        const dom = createMarkerDom(s)

        const marker = new maplibregl.Marker({
          element: dom.root,
          anchor: 'center',
          pitchAlignment: 'map',
          rotationAlignment: 'map',
        })
          .setLngLat([target.lng, target.lat])
          .setRotation(heading)
          .addTo(map)

        const labelMarker = new maplibregl.Marker({
          element: dom.labelRoot,
          anchor: 'bottom',
          offset: [0, -16],
          pitchAlignment: 'viewport',
          rotationAlignment: 'viewport',
        })
          .setLngLat([target.lng, target.lat])
          .addTo(map)

        const entry: MarkerEntry = {
          marker,
          labelMarker,
          ...dom,
          shipment: s,
          hovered: false,
          lng: target.lng,
          lat: target.lat,
          bearing: heading,
          animId: null,
        }

        const setHovered = (hover: boolean) => {
          entry.hovered = hover
          applyMarkerAppearance(
            entry,
            entry.shipment,
            entry.shipment.id === activeSelectedIdRef.current,
          )
        }

        dom.root.addEventListener('mouseenter', () => setHovered(true))
        dom.root.addEventListener('mouseleave', () => setHovered(false))
        dom.root.addEventListener('focus', () => setHovered(true))
        dom.root.addEventListener('blur', () => setHovered(false))
        dom.root.addEventListener('click', (e) => {
          e.stopPropagation()
          const targetId = entry.shipment.id
          if (targetId === activeSelectedIdRef.current) {
            const coords =
              routeCacheRef.current.get(
                `${entry.shipment.originWarehouseId}->${entry.shipment.destinationBranchId}`,
              ) ??
              getCorridorWaypoints(
                entry.shipment.originWarehouseId,
                entry.shipment.destinationBranchId,
              )
            updateCameraMode('fit')
            fitRouteBounds(coords)
          } else {
            lastFramedIdRef.current = null
            updateCameraMode('fit')
            onSelectRef.current(targetId)
          }
        })

        applyMarkerAppearance(entry, s, isSelected)
        store.set(s.id, entry)
        continue
      }

      existing.shipment = s
      applyMarkerAppearance(existing, s, isSelected)

      const startLng = existing.lng
      const startLat = existing.lat
      const startBearing = existing.bearing
      const dLng = target.lng - startLng
      const dLat = target.lat - startLat
      const dBearing = shortestAngleDelta(startBearing, heading)

      if (Math.abs(dLng) < 1e-6 && Math.abs(dLat) < 1e-6 && Math.abs(dBearing) < 0.1) {
        existing.marker.setRotation(heading)
        continue
      }

      if (existing.animId !== null) {
        cancelAnimationFrame(existing.animId)
      }

      const startTime = performance.now()
      const durationMs = 750

      const step = (nowTs: number) => {
        const rawT = Math.min(1, (nowTs - startTime) / durationMs)
        const eased = 1 - Math.pow(1 - rawT, 3)

        const curLng = startLng + dLng * eased
        const curLat = startLat + dLat * eased
        const curBearing = startBearing + dBearing * eased

        existing.lng = curLng
        existing.lat = curLat
        existing.bearing = curBearing
        existing.marker.setLngLat([curLng, curLat])
        existing.marker.setRotation(curBearing)
        existing.labelMarker.setLngLat([curLng, curLat])

        if (rawT < 1) {
          existing.animId = requestAnimationFrame(step)
        } else {
          existing.animId = null
        }
      }

      existing.animId = requestAnimationFrame(step)
    }

    // Track moving truck smoothly when Follow mode is explicitly active
    if (cameraModeRef.current === 'follow' && selectedShipment) {
      const pos = resolveShipmentPosition(selectedShipment)
      map.easeTo({
        center: [pos.lng, pos.lat],
        pitch: 55,
        duration: 750,
        essential: true,
      })
    }
  }, [shipments, loading, selectedShipment, updateCameraMode])

  // Auto-frame full origin->destination corridor whenever a shipment is selected or OSRM upgrades it
  useEffect(() => {
    if (loading || !styleReady || !selectedShipment || corridorRoute.coords.length < 2) return
    const expectedKey = `${selectedShipment.originWarehouseId}->${selectedShipment.destinationBranchId}`
    if (corridorRoute.key !== expectedKey) return

    const frameSignature = `${selectedShipment.id}:${corridorRoute.coords.length}`
    if (lastFramedIdRef.current !== selectedShipment.id) {
      lastFramedIdRef.current = selectedShipment.id
      lastFramedCorridorRef.current = frameSignature
      updateCameraMode('fit')
      fitRouteBounds(corridorRoute.coords)
    } else if (
      cameraModeRef.current === 'fit' &&
      lastFramedCorridorRef.current !== frameSignature
    ) {
      lastFramedCorridorRef.current = frameSignature
      fitRouteBounds(corridorRoute.coords)
    }
  }, [
    loading,
    styleReady,
    selectedShipment,
    corridorRoute,
    fitRouteBounds,
    updateCameraMode,
  ])

  // Pan to highway checkpoint when clicked in TelemetryInspector's stepper
  useEffect(() => {
    if (!focusStopTarget) return
    panToStop(focusStopTarget.lngLat)
  }, [focusStopTarget, panToStop])

  return (
    <section aria-label="Regional fleet map" className="flex min-h-[540px] flex-1 flex-col lg:basis-[58%]">
      <div
        id="live-nav-map-container"
        ref={containerRef}
        className="relative min-h-[540px] flex-1 overflow-hidden bg-map-canvas"
      >
        <div className="absolute top-3 left-3 z-20 flex w-60 flex-col rounded-md border border-border bg-background">
          <div className="flex items-center justify-between border-b border-hairline px-3 py-2">
            <span className="text-[10px] font-medium tracking-[0.04em] text-foreground uppercase">
              Fleet Overview <span className="text-signal">{'•'}</span>{' '}
              <span className="font-sans font-semibold tabular-nums">{enRoute.length}</span> En Route
            </span>
          </div>
          <div className="flex items-baseline justify-between border-b border-hairline px-3 py-2">
            <span className="text-[10px] tracking-[0.04em] text-muted-foreground uppercase">Avg Speed</span>
            <span className="font-sans text-sm font-semibold tabular-nums">
              {loading ? '--' : avgKmh} <span className="text-[10px] font-medium text-muted-foreground">KM/H</span>
            </span>
          </div>
          <ul className="flex max-h-48 flex-col overflow-auto p-1">
            {loading ? (
              <li className="px-2 py-2 text-[11px] text-muted-foreground">Connecting to fleet telemetry</li>
            ) : active.length === 0 ? (
              <li className="px-2 py-2 text-[11px] text-muted-foreground">No active shipments</li>
            ) : (
              active.map((s) => {
                const selected = s.id === (selectedShipment?.id ?? null)
                return (
                  <li key={s.id}>
                    <button
                      type="button"
                      onClick={() => {
                        if (s.id === (selectedShipment?.id ?? null)) {
                          handleFitRoute()
                        } else {
                          lastFramedIdRef.current = null
                          updateCameraMode('fit')
                          onSelect(s.id)
                        }
                      }}
                      aria-pressed={selected}
                      className={cn(
                        'flex h-7 w-full cursor-pointer select-none items-center justify-between gap-2 rounded-sm px-2 transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2',
                        selected ? 'bg-surface' : 'hover:bg-surface/70',
                      )}
                    >
                      <span
                        title={s.id}
                        className="inline-flex items-center gap-2 font-sans text-[11px] font-medium tabular-nums"
                      >
                        <StatusDot className={STATUS_META[s.status].dot} />
                        {formatShipmentNumber(s.id)}
                      </span>
                      <span
                        className={cn(
                          'rounded-sm px-1.5 py-px font-sans text-[10px] font-medium tabular-nums',
                          selected ? 'bg-signal text-signal-foreground' : 'bg-signal/10 text-signal-hover',
                        )}
                      >
                        {Math.round(s.progress)}%
                      </span>
                    </button>
                  </li>
                )
              })
            )}
          </ul>
        </div>

        <div
          role="group"
          aria-label="Map camera controls"
          className="absolute top-3 right-12 z-20 inline-flex overflow-hidden rounded-[2px] border border-border bg-background"
        >
          <button
            type="button"
            disabled={loading || !selectedShipment}
            onClick={handleFitRoute}
            aria-pressed={cameraMode === 'fit'}
            className={cn(
              'h-7 cursor-pointer select-none border-r border-border px-2.5 text-[11px] font-medium transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 disabled:pointer-events-none disabled:opacity-40',
              cameraMode === 'fit'
                ? 'bg-signal text-signal-foreground'
                : 'text-foreground hover:bg-surface',
            )}
          >
            Fit Route
          </button>
          <button
            type="button"
            disabled={loading || !selectedShipment}
            onClick={handleFollow}
            aria-pressed={cameraMode === 'follow'}
            className={cn(
              'h-7 cursor-pointer select-none px-2.5 text-[11px] font-medium transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 disabled:pointer-events-none disabled:opacity-40',
              cameraMode === 'follow'
                ? 'bg-signal text-signal-foreground'
                : 'text-foreground hover:bg-surface',
            )}
          >
            Follow
          </button>
        </div>

        <span className="pointer-events-none absolute right-3 bottom-3 z-20 rounded-sm border border-border bg-background px-1.5 py-0.5 text-[10px] tracking-[0.04em] text-muted-foreground uppercase">
          3D Corridor Map {'//'} MapLibre GL + OSRM
        </span>
      </div>
    </section>
  )
}

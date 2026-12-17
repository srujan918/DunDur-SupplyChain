import type { Shipment, ShipmentStatus } from '@/lib/shipments/types'

export interface ProductLabelInfo {
  name: string
  shortBadge: string
  isRecycled: boolean
}

export const PRODUCT_LABEL_MAP: Record<string, ProductLabelInfo> = {
  'DM-75GSM-A4': {
    name: 'Standard A4 Paper',
    shortBadge: 'Standard A4',
    isRecycled: false,
  },
  'DM-80GSM-A4': {
    name: 'Executive A4 Paper',
    shortBadge: 'Executive A4',
    isRecycled: false,
  },
  'DM-RCY-A4': {
    name: 'Recycled A4 Paper',
    shortBadge: 'Recycled A4',
    isRecycled: true,
  },
  'DM-120GSM-A3': {
    name: 'Heavy A3 Paper',
    shortBadge: 'Heavy A3',
    isRecycled: false,
  },
  'DM-90GSM-LGL': {
    name: 'Legal Bond Paper',
    shortBadge: 'Legal Bond',
    isRecycled: false,
  },
}

export const HUB_LABEL_MAP: Record<string, string> = {
  'WH-BLR': 'Bengaluru Hub',
  'WH-CHN': 'Chennai Hub',
  'WH-MUM': 'Mumbai Hub',
  'BR-CHN': 'Chennai Branch',
  'BR-HYD': 'Hyderabad Branch',
  'BR-MYS': 'Mysuru Branch',
  'BR-HBL': 'Hubballi Branch',
  'BR-COK': 'Kochi Branch',
  'BR-PUN': 'Pune Branch',
  'BR-WFD': 'Whitefield Branch',
}

export const SUPPLIER_LABEL_MAP: Record<string, string> = {
  'SUP-TNPL': 'TNPL Karur Mill',
  'SUP-WCP': 'West Coast Paper',
  'SUP-BILT': 'BILT Graphic Paper',
  'SUP-GVR': 'Deccan Recycled Fiber',
}

export const STATUS_LABEL_MAP: Record<ShipmentStatus, string> = {
  DISPATCHED: 'Dispatched',
  IN_TRANSIT: 'In Transit',
  DELAYED: 'Delayed',
  MISSING: 'Missing',
  DELIVERED: 'Delivered',
}

const EVENT_TYPE_LABEL_MAP: Record<string, string> = {
  DISPATCHED: 'Dispatched',
  PICKUP: 'Pickup',
  CHECKPOINT: 'Checkpoint',
  STATUS_CHANGE: 'Status Change',
  DELAY: 'Delayed',
  MISSING: 'Missing',
  DELIVERED: 'Delivered',
  SYSTEM: 'System',
}

/**
 * Formats internal shipment IDs (e.g. SHP-1001, SHP-1009, SHP-1010) into
 * clean short numbers (#101, #109, #110) while preserving sequence cleanly.
 */
export function formatShipmentNumber(id: string): string {
  const trimmed = id.trim()
  const match = /^(?:SHP-)?(\d+)$/i.exec(trimmed)
  if (!match) return trimmed.startsWith('#') ? trimmed : `#${trimmed}`

  const num = Number.parseInt(match[1], 10)
  if (!Number.isFinite(num)) return `#${trimmed}`

  const shortNum = num >= 1000 && num < 2000 ? num - 900 : num
  return `#${shortNum}`
}

export function getProductLabel(sku: string): ProductLabelInfo {
  const key = sku.trim().toUpperCase()
  return (
    PRODUCT_LABEL_MAP[key] ?? {
      name: sku.trim(),
      shortBadge: sku.trim(),
      isRecycled: key.includes('RCY'),
    }
  )
}

export function getHubLabel(hubId: string): string {
  const key = hubId.trim().toUpperCase()
  if (HUB_LABEL_MAP[key]) return HUB_LABEL_MAP[key]
  return hubId.replace(/^(WH|BR)-/i, '').trim()
}

export function getSupplierLabel(supplierId: string): string {
  const key = supplierId.trim().toUpperCase()
  return SUPPLIER_LABEL_MAP[key] ?? supplierId.trim()
}

export function getStatusLabel(status: string): string {
  const key = status.trim().toUpperCase() as ShipmentStatus
  return STATUS_LABEL_MAP[key] ?? status
}

export function getEventTypeLabel(eventType: string): string {
  const key = eventType.trim().toUpperCase()
  return EVENT_TYPE_LABEL_MAP[key] ?? getStatusLabel(key)
}

/**
 * Cleans legacy raw codes inside store.json event messages on render:
 * - Replaces SKU codes (DM-RCY-A4 -> Recycled A4 Paper)
 * - Replaces SHP-XXXX IDs with #10X
 * - Replaces uppercase status enum words (DELIVERED -> Delivered)
 * - Replaces hub codes/abbreviations (Bengaluru DC -> Bengaluru Hub, WH-BLR -> Bengaluru Hub)
 * - Normalizes km/h -> KM/H
 */
export function humanizeEventMessage(
  message: string,
  _shipment?: Shipment | null,
): string {
  let out = message

  for (const [sku, info] of Object.entries(PRODUCT_LABEL_MAP)) {
    const escaped = sku.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    out = out.replace(new RegExp(`\\b${escaped}\\b`, 'gi'), info.name)
  }

  out = out.replace(/\bSHP-(\d+)\b/gi, (full) => formatShipmentNumber(full))

  for (const [hubCode, hubName] of Object.entries(HUB_LABEL_MAP)) {
    const escaped = hubCode.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    out = out.replace(new RegExp(`\\b${escaped}\\b`, 'gi'), hubName)
  }

  out = out
    .replace(/\bBengaluru DC\b/gi, 'Bengaluru Hub')
    .replace(/\bChennai Depot\b/gi, 'Chennai Hub')
    .replace(/\bMumbai DC\b/gi, 'Mumbai Hub')

  for (const [rawStatus, label] of Object.entries(STATUS_LABEL_MAP)) {
    out = out.replace(new RegExp(`\\b${rawStatus}\\b`, 'g'), label)
  }

  out = out.replace(/\bkm\/h\b/gi, 'KM/H')
  return out
}

/**
 * Matches a search query against raw internal codes, plain-English hub/product/supplier/status
 * labels, or short shipment numbers (e.g. "105" or "#105").
 */
export function matchesSupplyQuery(
  query: string,
  fields: Array<string | number | null | undefined>,
): boolean {
  const raw = query.trim().toLowerCase()
  if (!raw) return true

  const strippedHash = raw.startsWith('#') ? raw.slice(1).trim() : raw
  const candidateTokens = new Set<string>([raw])
  if (strippedHash) {
    candidateTokens.add(strippedHash)
    if (/^\d{3}$/.test(strippedHash)) {
      const shortNum = Number.parseInt(strippedHash, 10)
      if (shortNum >= 100 && shortNum < 1000) {
        candidateTokens.add(`shp-${shortNum + 900}`)
      }
    }
  }

  const expanded: string[] = []
  for (const field of fields) {
    if (field === null || field === undefined) continue
    const str = String(field).trim()
    if (!str) continue
    expanded.push(str.toLowerCase())

    const upper = str.toUpperCase()
    if (/^SHP-\d+$/i.test(str)) {
      const numLabel = formatShipmentNumber(str).toLowerCase()
      expanded.push(numLabel, numLabel.slice(1))
    }
    if (PRODUCT_LABEL_MAP[upper]) {
      expanded.push(PRODUCT_LABEL_MAP[upper].name.toLowerCase())
      expanded.push(PRODUCT_LABEL_MAP[upper].shortBadge.toLowerCase())
      if (PRODUCT_LABEL_MAP[upper].isRecycled) expanded.push('recycled')
    }
    if (HUB_LABEL_MAP[upper]) {
      expanded.push(HUB_LABEL_MAP[upper].toLowerCase())
    }
    if (SUPPLIER_LABEL_MAP[upper]) {
      expanded.push(SUPPLIER_LABEL_MAP[upper].toLowerCase())
    }
    if (STATUS_LABEL_MAP[upper as ShipmentStatus]) {
      expanded.push(STATUS_LABEL_MAP[upper as ShipmentStatus].toLowerCase())
    }
  }

  const haystack = expanded.join(' ')
  for (const token of candidateTokens) {
    if (haystack.includes(token)) return true
  }
  return false
}

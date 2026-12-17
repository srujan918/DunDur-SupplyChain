import type { ShipmentStatus } from './types'

function upperMeridiem(value: string): string {
  return value.replace(/\b(am|pm)\b/i, (m) => m.toUpperCase())
}

export function formatClock(iso: string | number): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '--:--:--'
  return upperMeridiem(
    d.toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    }),
  )
}

export function formatDateClock(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '--'
  const date = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
  return `${date}, ${formatClock(iso)}`
}

export function formatEtaClock(iso: string | number): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '--'
  return upperMeridiem(
    d.toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }),
  )
}

export function formatEta(iso: string, now: number) {
  const diff = Date.parse(iso) - now
  if (diff <= 0) return 'now'
  const totalMin = Math.round(diff / 60_000)
  const h = Math.floor(totalMin / 60)
  const m = totalMin % 60
  return h > 0 ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m`
}

export function formatAgo(iso: string, now: number) {
  const min = Math.max(0, Math.round((now - Date.parse(iso)) / 60_000))
  if (min < 1) return 'just now'
  if (min < 60) return `${min}m ago`
  return `${Math.floor(min / 60)}h ${min % 60}m ago`
}

export const nf = new Intl.NumberFormat('en-US')
export const nf1 = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1, minimumFractionDigits: 1 })

export const STATUS_META: Record<ShipmentStatus, { label: string; dot: string; text: string; bar: string }> = {
  DISPATCHED: { label: 'Dispatched', dot: 'bg-status-dispatched', text: 'text-muted-foreground', bar: 'bg-status-dispatched' },
  IN_TRANSIT: { label: 'In Transit', dot: 'bg-status-transit', text: 'text-status-transit', bar: 'bg-signal' },
  DELAYED: { label: 'Delayed', dot: 'bg-status-delayed', text: 'text-status-delayed', bar: 'bg-status-delayed' },
  MISSING: { label: 'Missing', dot: 'bg-status-missing', text: 'text-status-missing', bar: 'bg-status-missing' },
  DELIVERED: { label: 'Delivered', dot: 'bg-status-delivered', text: 'text-status-delivered', bar: 'bg-status-delivered' },
}

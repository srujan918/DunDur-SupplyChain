import { formatClock } from '@/lib/shipments/format'

interface StatusBarProps {
  lastTick: number | null
  shown: number
  total: number
  unit: string
}

export function StatusBar({ lastTick, shown, total, unit }: StatusBarProps) {
  return (
    <footer className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 border-t border-border px-4 py-1.5 font-sans text-[11px] text-muted-foreground tabular-nums lg:px-6">
      <div className="flex flex-wrap items-center gap-x-4">
        <span className="font-medium">SCC v0.1.0 (CP-01)</span>
        <span className="tabular-nums">
          {shown} of {total} {unit}
        </span>
        <span className="tabular-nums">Last sync {lastTick ? formatClock(lastTick) : '--:--:--'}</span>
      </div>
      <nav aria-label="Legal" className="flex items-center gap-4 font-sans text-[11px]">
        <a href="#terms" className="hover:text-foreground hover:underline">Terms</a>
        <a href="#privacy" className="hover:text-foreground hover:underline">Privacy</a>
      </nav>
    </footer>
  )
}

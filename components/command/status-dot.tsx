import { cn } from '@/lib/utils'

export function StatusDot({ className, pulse = false }: { className?: string; pulse?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn('inline-block size-1.5 shrink-0 rounded-full', pulse && 'animate-live-pulse', className)}
    />
  )
}

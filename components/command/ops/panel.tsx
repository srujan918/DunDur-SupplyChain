import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

interface PanelProps {
  title: ReactNode
  aside?: ReactNode
  children: ReactNode
  className?: string
  bodyClassName?: string
}

export function Panel({ title, aside, children, className, bodyClassName }: PanelProps) {
  return (
    <section className={cn('flex min-h-0 flex-col rounded-md border border-border bg-background', className)}>
      <header className="flex min-h-9 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-hairline bg-surface px-4 py-1.5">
        <h2 className="text-[10px] font-medium tracking-[0.04em] text-muted-foreground uppercase">{title}</h2>
        {aside}
      </header>
      <div className={cn('flex min-h-0 flex-col', bodyClassName)}>{children}</div>
    </section>
  )
}

'use client'

import { motion } from 'framer-motion'
import { useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/utils'

const HOLD_MS = 600

interface HoldButtonProps {
  label: string
  holdingLabel?: string
  doneLabel?: string
  onConfirm: () => void | Promise<unknown>
  tone?: 'neutral' | 'danger'
  className?: string
  disabled?: boolean
}

export function HoldButton({
  label,
  holdingLabel = 'Keep holding',
  doneLabel = 'Done',
  onConfirm,
  tone = 'neutral',
  className,
  disabled,
}: HoldButtonProps) {
  const [phase, setPhase] = useState<'idle' | 'holding' | 'done'>('idle')
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current)
  }, [])

  const start = () => {
    if (disabled || phase !== 'idle') return
    setPhase('holding')
    timer.current = setTimeout(async () => {
      setPhase('done')
      await onConfirm()
      timer.current = setTimeout(() => setPhase('idle'), 900)
    }, HOLD_MS)
  }

  const cancel = () => {
    if (phase !== 'holding') return
    if (timer.current) clearTimeout(timer.current)
    setPhase('idle')
  }

  const danger = tone === 'danger'

  return (
    <button
      type="button"
      disabled={disabled}
      onPointerDown={(e) => {
        if (e.button === 0) start()
      }}
      onPointerUp={cancel}
      onPointerLeave={cancel}
      onPointerCancel={cancel}
      onKeyDown={(e) => {
        if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
          e.preventDefault()
          start()
        }
      }}
      onKeyUp={(e) => {
        if (e.key === ' ' || e.key === 'Enter') cancel()
      }}
      onContextMenu={(e) => e.preventDefault()}
      aria-label={`${label}. Press and hold to confirm.`}
      className={cn(
        'relative isolate inline-flex h-8 select-none items-center justify-center overflow-hidden rounded-sm border px-3 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 disabled:pointer-events-none disabled:opacity-50',
        danger
          ? 'border-destructive/40 text-destructive hover:bg-destructive/5'
          : 'border-border text-foreground hover:bg-surface',
        className,
      )}
    >
      <motion.span
        aria-hidden="true"
        className={cn('absolute inset-0 -z-10 origin-left', danger ? 'bg-destructive/15' : 'bg-foreground/10')}
        initial={false}
        animate={{ scaleX: phase === 'idle' ? 0 : 1 }}
        transition={phase === 'holding' ? { duration: HOLD_MS / 1000, ease: 'linear' } : { duration: 0.15, ease: 'easeOut' }}
      />
      <span className="tabular-nums">
        {phase === 'holding' ? holdingLabel : phase === 'done' ? doneLabel : label}
      </span>
    </button>
  )
}

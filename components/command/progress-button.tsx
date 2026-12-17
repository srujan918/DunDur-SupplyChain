'use client'

import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/utils'

type Phase = 'idle' | 'pending' | 'done'

interface ProgressButtonProps {
  label: string
  pendingLabel: string
  doneLabel: string
  onAction: () => Promise<boolean>
  onSettled?: () => void
  className?: string
  disabled?: boolean
}

const swap = { duration: 0.14, ease: [0.2, 0, 0, 1] as const }

export function ProgressButton({
  label,
  pendingLabel,
  doneLabel,
  onAction,
  onSettled,
  className,
  disabled,
}: ProgressButtonProps) {
  const [phase, setPhase] = useState<Phase>('idle')
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current)
  }, [])

  const run = async () => {
    if (phase !== 'idle') return
    setPhase('pending')
    const ok = await onAction()
    if (!ok) {
      setPhase('idle')
      return
    }
    setPhase('done')
    timer.current = setTimeout(() => {
      setPhase('idle')
      onSettled?.()
    }, 700)
  }

  const text = phase === 'pending' ? pendingLabel : phase === 'done' ? doneLabel : label

  return (
    <motion.button
      layout
      transition={{ layout: swap }}
      type="button"
      disabled={disabled || phase !== 'idle'}
      aria-live="polite"
      onClick={run}
      data-phase={phase}
      className={cn(
        'relative inline-flex h-8 items-center justify-center gap-2 overflow-hidden rounded-sm px-3 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-default',
        phase === 'done'
          ? 'bg-status-delivered text-primary-foreground'
          : 'bg-primary text-primary-foreground hover:bg-primary/90',
        className,
      )}
    >
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={phase}
          layout="position"
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={swap}
          className="inline-flex items-center gap-2 whitespace-nowrap"
        >
          {phase === 'done' && <span aria-hidden="true" className="size-1.5 rounded-full bg-primary-foreground" />}
          {text}
        </motion.span>
      </AnimatePresence>
      {phase === 'pending' && (
        <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-0.5 overflow-hidden bg-primary-foreground/15">
          <motion.span
            className="block h-full w-1/3 bg-primary-foreground/80"
            initial={{ x: '-100%' }}
            animate={{ x: '300%' }}
            transition={{ duration: 0.8, ease: 'linear', repeat: Infinity }}
          />
        </span>
      )}
    </motion.button>
  )
}

'use client'

import { type FormEvent, useState } from 'react'
import {
  DEMO_PRESETS,
  type DemoPreset,
  authenticateOperator,
  saveSession,
} from '@/lib/auth/session'
import { WAREHOUSES } from '@/lib/shipments/reference'

export default function LoginPage() {
  const [operatorId, setOperatorId] = useState('')
  const [accessKey, setAccessKey] = useState('')
  const [hub, setHub] = useState(WAREHOUSES[0].id)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setError(null)
    const result = authenticateOperator({ operatorId, accessKey, hub })
    if (!result.ok) {
      setError(result.error)
      return
    }
    setSubmitting(true)
    saveSession(result.session)
    window.location.assign('/')
  }

  const handlePreset = (preset: DemoPreset) => {
    setError(null)
    setOperatorId(preset.operatorId)
    setAccessKey(preset.accessKey)
    setHub(preset.hub)
    setSubmitting(true)
    saveSession({
      operatorId: preset.operatorId,
      role: preset.role,
      roleLabel: preset.roleLabel,
      hub: preset.hub,
      authenticatedAt: new Date().toISOString(),
    })
    window.location.assign('/')
  }

  return (
    <div className="flex min-h-dvh items-center justify-center bg-surface px-4 py-8 text-foreground">
      <div className="w-full max-w-md rounded-[4px] border border-border bg-background">
        <header className="flex flex-col gap-2 border-b border-border px-5 py-4">
          <div className="flex items-center justify-between gap-2">
            <span className="font-sans text-[10px] font-medium tracking-[0.04em] text-muted-foreground uppercase tabular-nums">
              AUTH GATEWAY v1.0
            </span>
            <span className="inline-flex items-center gap-1.5 font-sans text-[10px] font-medium tracking-[0.04em] text-status-delivered uppercase tabular-nums">
              <span
                aria-hidden="true"
                className="inline-block size-1.5 rounded-full bg-status-delivered animate-live-pulse"
              />
              SYSTEM ONLINE {'•'} 8 ACTIVE CORRIDORS
            </span>
          </div>
          <div className="flex flex-col gap-0.5 leading-tight">
            <h1 className="text-sm font-semibold tracking-wide">
              DUNDER MIFFLIN <span className="text-muted-foreground">{'//'}</span> SUPPLY CHAIN COMMAND
            </h1>
            <p className="text-[11px] font-normal tracking-normal text-muted-foreground">
              Limitless Paper in a Paperless World
            </p>
          </div>
        </header>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4 px-5 py-5" noValidate>
          {error && (
            <div
              role="alert"
              className="rounded-[2px] border border-destructive/40 bg-destructive/[0.06] px-3 py-2 text-xs text-destructive"
            >
              {error}
            </div>
          )}

          <label className="flex flex-col gap-1.5">
            <span className="flex items-baseline justify-between text-[11px] font-medium">
              Operator ID / Email
              <span className="font-sans text-[10px] font-normal text-muted-foreground tabular-nums">operatorId</span>
            </span>
            <input
              type="text"
              autoComplete="username"
              value={operatorId}
              onChange={(e) => setOperatorId(e.target.value)}
              placeholder="commander@dundermifflin.in"
              className="h-8 w-full rounded-[2px] border border-input bg-background px-2.5 text-xs outline-none transition-colors focus:border-foreground/60 focus-visible:outline-2 focus-visible:outline-offset-1"
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="flex items-baseline justify-between text-[11px] font-medium">
              Access Key
              <span className="font-sans text-[10px] font-normal text-muted-foreground tabular-nums">accessKey</span>
            </span>
            <input
              type="password"
              autoComplete="current-password"
              value={accessKey}
              onChange={(e) => setAccessKey(e.target.value)}
              placeholder="Enter operator key (e.g. DM-CMD-01)"
              className="h-8 w-full rounded-[2px] border border-input bg-background px-2.5 font-sans text-xs outline-none transition-colors focus:border-foreground/60 focus-visible:outline-2 focus-visible:outline-offset-1 tabular-nums"
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="flex items-baseline justify-between text-[11px] font-medium">
              Operating Hub <span className="text-[10px] font-normal text-muted-foreground">(Optional)</span>
            </span>
            <select
              value={hub}
              onChange={(e) => setHub(e.target.value)}
              className="h-8 w-full rounded-[2px] border border-input bg-background px-2 text-xs outline-none transition-colors focus:border-foreground/60 focus-visible:outline-2 focus-visible:outline-offset-1"
            >
              {WAREHOUSES.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.id} {w.name}
                </option>
              ))}
            </select>
          </label>

          <button
            type="submit"
            disabled={submitting}
            className="mt-1 inline-flex h-8 w-full items-center justify-center rounded-[2px] bg-signal px-3 text-xs font-medium text-signal-foreground transition-colors hover:bg-signal-hover focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-60"
          >
            {submitting ? 'Entering Command...' : 'Enter Command'}
          </button>
        </form>

        <section
          aria-label="Demo operator presets"
          className="flex flex-col gap-2 border-t border-border bg-surface px-5 py-3.5"
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-medium tracking-[0.04em] text-muted-foreground uppercase">
              1-Click Demo Presets
            </span>
            <span className="font-sans text-[10px] font-medium tracking-[0.04em] text-muted-foreground tabular-nums">RBAC ROLE</span>
          </div>
          <div className="flex flex-col gap-1.5">
            {DEMO_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                disabled={submitting}
                onClick={() => handlePreset(preset)}
                className="flex w-full items-center justify-between gap-3 rounded-[2px] border border-border bg-background px-2.5 py-2 text-left transition-colors hover:border-signal/60 hover:bg-background focus-visible:outline-2 focus-visible:outline-offset-1 disabled:opacity-60"
              >
                <span className="flex min-w-0 flex-col">
                  <span className="text-xs font-medium text-foreground">{preset.title}</span>
                  <span className="truncate text-[11px] text-muted-foreground">{preset.summary}</span>
                </span>
                <span className="shrink-0 rounded-[2px] border border-hairline bg-surface px-1.5 py-0.5 font-sans text-[10px] font-medium text-muted-foreground tabular-nums">
                  {preset.accessKey}
                </span>
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>
  )
}

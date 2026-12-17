'use client'

import { type FormEvent, useState } from 'react'
import {
  DEMO_PRESETS,
  type DemoPreset,
  authenticateOperator,
  saveSession,
} from '@/lib/auth/session'
import { WAREHOUSES } from '@/lib/shipments/reference'

const CORRIDOR_STATS = [
  { label: '3 REGIONAL HUBS', detail: 'BLR · MUM · MAA' },
  { label: '8 ACTIVE CORRIDORS', detail: 'MapLibre + OSRM' },
  { label: '12 HUB × SKU CURVES', detail: '95% Target · Z = 1.65' },
  { label: 'DISPATCH BRIEF ENGINE', detail: 'Local GPU · Qwen2.5 + Fallback' },
] as const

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
    <div className="grid min-h-screen w-full grid-cols-1 bg-background text-foreground lg:grid-cols-[1.25fr_1fr]">
      {/* Left Panel: Operational Network Overview */}
      <section
        aria-label="Dunder Mifflin network overview"
        className="flex flex-col justify-between gap-8 border-b border-border p-6 lg:border-r lg:border-b-0 lg:p-10"
        style={{
          backgroundColor: '#F7F7F5',
          backgroundImage:
            'linear-gradient(to right, #EAEAE5 1px, transparent 1px), linear-gradient(to bottom, #EAEAE5 1px, transparent 1px)',
          backgroundSize: '32px 32px',
        }}
      >
        {/* Top Brand & Status Bar */}
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <svg
              aria-hidden="true"
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 32 32"
              width="32"
              height="32"
              className="shrink-0"
            >
              <rect width="32" height="32" rx="7" fill="#EA580C" />
              <polygon points="16,5.5 26,10.5 16,15.5 6,10.5" fill="#FFFFFF" />
              <path
                d="M6 15.5L16 20.5L26 15.5"
                fill="none"
                stroke="#FFFFFF"
                strokeWidth="2.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M6 20.5L16 25.5L26 20.5"
                fill="none"
                stroke="#FFFFFF"
                strokeWidth="2.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <div className="flex flex-col leading-tight">
              <span className="text-sm font-semibold tracking-wide text-foreground">
                DUNDER MIFFLIN <span className="text-muted-foreground">{'//'}</span> SUPPLY CHAIN COMMAND
              </span>
              <span className="text-[11px] font-normal text-muted-foreground">
                Limitless Paper in a Paperless World
              </span>
            </div>
          </div>

          <span className="inline-flex items-center gap-1.5 font-sans text-[11px] font-medium tracking-[0.04em] text-status-delivered uppercase tabular-nums">
            <span
              aria-hidden="true"
              className="inline-block size-1.5 rounded-full bg-status-delivered animate-live-pulse"
            />
            SYSTEM ONLINE
          </span>
        </header>

        {/* Middle Focal Schematic: Indian Corridor Topology */}
        <div className="flex flex-col gap-3 rounded-[4px] border border-border bg-background/95 p-4 lg:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline pb-2.5">
            <span className="text-[10px] font-medium tracking-[0.04em] text-muted-foreground uppercase">
              South &amp; West India Freight Topology
            </span>
            <div className="flex flex-wrap items-center gap-4 text-[10px] text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block size-1.5 rounded-full bg-foreground" />
                Primary Hub
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block size-1.5 rounded-full border border-foreground bg-background" />
                Branch Node
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-0.5 w-3 bg-[#EA580C]" />
                Priority / Alert Route
              </span>
            </div>
          </div>

          <svg
            viewBox="0 0 640 280"
            role="img"
            aria-label="Dunder Mifflin corridor topology linking Mumbai Hub, Bengaluru Hub, and Chennai Hub to regional branches"
            className="h-auto w-full select-none"
          >
            {/* Base Corridor Links */}
            <line x1="115" y1="68" x2="215" y2="122" stroke="#D4D4CF" strokeWidth="1.5" />
            <line x1="295" y1="170" x2="215" y2="122" stroke="#D4D4CF" strokeWidth="1.5" />
            <line x1="295" y1="170" x2="395" y2="70" stroke="#A3A39E" strokeWidth="1.5" />
            <line x1="505" y1="168" x2="395" y2="70" stroke="#D4D4CF" strokeWidth="1.5" />
            <line x1="295" y1="170" x2="505" y2="168" stroke="#A3A39E" strokeWidth="1.5" />
            <line x1="295" y1="170" x2="205" y2="218" stroke="#A3A39E" strokeWidth="1.5" />

            {/* Priority / Alert Corridors in Signal Orange */}
            <line
              x1="115"
              y1="68"
              x2="165"
              y2="128"
              stroke="#EA580C"
              strokeWidth="2"
              strokeDasharray="4 3"
            />
            <line
              x1="505"
              y1="168"
              x2="290"
              y2="246"
              stroke="#EA580C"
              strokeWidth="2"
            />
            <line
              x1="295"
              y1="170"
              x2="375"
              y2="196"
              stroke="#EA580C"
              strokeWidth="2"
            />

            {/* Branch Nodes (6px circles) */}
            <g>
              <circle cx="165" cy="128" r="3.5" fill="#FFFFFF" stroke="#EA580C" strokeWidth="1.75" />
              <text x="165" y="145" textAnchor="middle" fontSize="11" fontWeight="500" fill="#141416">
                Pune
              </text>
            </g>

            <g>
              <circle cx="215" cy="122" r="3.5" fill="#FFFFFF" stroke="#66666B" strokeWidth="1.5" />
              <text x="225" y="114" textAnchor="start" fontSize="11" fontWeight="500" fill="#141416">
                Hubballi
              </text>
            </g>

            <g>
              <circle cx="395" cy="70" r="3.5" fill="#FFFFFF" stroke="#66666B" strokeWidth="1.5" />
              <text x="395" y="54" textAnchor="middle" fontSize="11" fontWeight="500" fill="#141416">
                Hyderabad
              </text>
            </g>

            <g>
              <circle cx="375" cy="196" r="3.5" fill="#FFFFFF" stroke="#EA580C" strokeWidth="1.75" />
              <text x="386" y="210" textAnchor="start" fontSize="11" fontWeight="500" fill="#141416">
                Whitefield
              </text>
            </g>

            <g>
              <circle cx="205" cy="218" r="3.5" fill="#FFFFFF" stroke="#66666B" strokeWidth="1.5" />
              <text x="194" y="222" textAnchor="end" fontSize="11" fontWeight="500" fill="#141416">
                Mysuru
              </text>
            </g>

            <g>
              <circle cx="290" cy="246" r="3.5" fill="#FFFFFF" stroke="#EA580C" strokeWidth="1.75" />
              <text x="290" y="264" textAnchor="middle" fontSize="11" fontWeight="500" fill="#141416">
                Kochi
              </text>
            </g>

            {/* Primary Hub Nodes */}
            <g>
              <circle cx="115" cy="68" r="5" fill="#141416" />
              <circle cx="115" cy="68" r="2" fill="#EA580C" />
              <text x="115" y="51" textAnchor="middle" fontSize="11.5" fontWeight="600" fill="#141416">
                Mumbai Hub
              </text>
            </g>

            <g>
              <circle cx="295" cy="170" r="5" fill="#141416" />
              <circle cx="295" cy="170" r="2" fill="#EA580C" />
              <text x="295" y="153" textAnchor="middle" fontSize="11.5" fontWeight="600" fill="#141416">
                Bengaluru Hub
              </text>
            </g>

            <g>
              <circle cx="505" cy="168" r="5" fill="#141416" />
              <circle cx="505" cy="168" r="2" fill="#EA580C" />
              <text x="505" y="151" textAnchor="middle" fontSize="11.5" fontWeight="600" fill="#141416">
                Chennai Hub
              </text>
            </g>
          </svg>
        </div>

        {/* Lower 4-Column / 2x2 Spec Strip + Footer */}
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-2 border-t border-l border-border bg-background xl:grid-cols-4">
            {CORRIDOR_STATS.map((stat) => (
              <div
                key={stat.label}
                className="flex flex-col justify-between gap-1 border-r border-b border-border px-3.5 py-3"
              >
                <span className="font-sans text-[10px] font-semibold tracking-[0.04em] text-foreground uppercase tabular-nums">
                  {stat.label}
                </span>
                <span className="font-sans text-[11px] text-muted-foreground tabular-nums">
                  {stat.detail}
                </span>
              </div>
            ))}
          </div>

          <footer className="font-sans text-[11px] text-muted-foreground tabular-nums">
            SCC v0.2.0 {'·'} Internal Operations Portal
          </footer>
        </div>
      </section>

      {/* Right Panel: Auth Gateway */}
      <main className="flex items-center justify-center bg-[#FFFFFF] px-6 py-10 lg:px-10">
        <div className="w-full max-w-md rounded-[4px] border border-border bg-[#FFFFFF]">
          <div className="flex flex-col gap-1 border-b border-border px-5 py-4">
            <h1 className="font-sans text-xs font-semibold tracking-[0.04em] text-foreground uppercase">
              OPERATOR SIGN IN
            </h1>
            <p className="font-sans text-xs text-muted-foreground">
              Authenticate to access Live Matrix, Inventory Predictor, and Event Ledger.
            </p>
          </div>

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
              <span className="text-[11px] font-medium text-foreground">
                Operator ID / Email
              </span>
              <input
                type="text"
                autoComplete="username"
                value={operatorId}
                onChange={(e) => setOperatorId(e.target.value)}
                placeholder="commander@dundermifflin.in"
                className="h-8 w-full rounded-[2px] border border-input bg-background px-2.5 font-sans text-xs outline-none transition-colors focus:border-foreground/60 focus-visible:outline-2 focus-visible:outline-offset-1"
              />
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="text-[11px] font-medium text-foreground">
                Access Key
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
              <span className="flex items-baseline justify-between text-[11px] font-medium text-foreground">
                Operating Hub <span className="text-[10px] font-normal text-muted-foreground">(Optional)</span>
              </span>
              <select
                value={hub}
                onChange={(e) => setHub(e.target.value)}
                className="h-8 w-full rounded-[2px] border border-input bg-background px-2 font-sans text-xs outline-none transition-colors focus:border-foreground/60 focus-visible:outline-2 focus-visible:outline-offset-1"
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
              className="mt-1 inline-flex h-8 w-full cursor-pointer items-center justify-center rounded-[2px] bg-signal px-3 font-sans text-xs font-medium text-signal-foreground transition-colors hover:bg-signal-hover focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-60"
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
                1-CLICK DEMO PRESETS
              </span>
              <span className="font-sans text-[10px] font-medium tracking-[0.04em] text-muted-foreground tabular-nums">
                RBAC ROLE
              </span>
            </div>
            <div className="flex flex-col gap-1.5">
              {DEMO_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  disabled={submitting}
                  onClick={() => handlePreset(preset)}
                  className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-[2px] border border-border bg-[#FFFFFF] px-2.5 py-2 text-left transition-colors hover:border-[#EA580C] focus-visible:outline-2 focus-visible:outline-offset-1 disabled:opacity-60"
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
      </main>
    </div>
  )
}

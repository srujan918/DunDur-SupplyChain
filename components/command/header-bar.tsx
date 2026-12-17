'use client'

import { type OperatorSession, type RolePermissions, clearSession } from '@/lib/auth/session'
import { cn } from '@/lib/utils'
import type { WorkspaceTab } from './filter-bar'
import { HoldButton } from './hold-button'
import { StatusDot } from './status-dot'

interface HeaderBarProps {
  live: boolean
  loading: boolean
  activeTab?: WorkspaceTab
  session: OperatorSession
  permissions: RolePermissions
  onToggleLive: () => void
  onReset: () => Promise<void>
  onOpenDispatch: () => void
  onSignOut?: () => void
}

export function HeaderBar({
  live,
  loading,
  activeTab = 'matrix',
  session,
  permissions,
  onToggleLive,
  onReset,
  onOpenDispatch,
  onSignOut,
}: HeaderBarProps) {
  const feedActive = live && !loading
  return (
    <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-b border-border px-4 py-3 lg:px-6">
      <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
        <div className="flex flex-col leading-tight">
          <h1 className="text-sm font-semibold tracking-wide whitespace-nowrap">
            DUNDER MIFFLIN <span className="text-muted-foreground">{'//'}</span> SUPPLY CHAIN COMMAND
          </h1>
          <p className="text-[11px] font-normal tracking-normal text-muted-foreground whitespace-nowrap">
            Limitless Paper in a Paperless World
          </p>
        </div>
        <span className="rounded-sm border border-border bg-surface px-1.5 py-0.5 font-sans text-[11px] font-medium tracking-[0.04em] text-muted-foreground tabular-nums">
          {activeTab === 'inventory' ? 'CP-02: INVENTORY PREDICTOR' : 'CP-01: SHIPMENT TRACKER'}
        </span>
        <span
          className={cn(
            'inline-flex items-center gap-1.5 font-sans text-[11px] font-medium tracking-[0.04em]',
            feedActive ? 'text-status-delivered' : 'text-muted-foreground',
          )}
          role="status"
        >
          <StatusDot className={feedActive ? 'bg-status-delivered' : 'bg-status-dispatched'} pulse={feedActive} />
          {loading ? 'CONNECTING' : live ? 'LIVE FEED' : 'FEED PAUSED'}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div
          className="inline-flex h-8 items-center gap-2 rounded-sm border border-border bg-surface px-2.5 text-[11px]"
          title={session.operatorId}
        >
          <span className="font-medium text-foreground">{session.roleLabel}</span>
          <span className="text-muted-foreground">{'·'}</span>
          <span className="font-sans text-[10px] text-muted-foreground tabular-nums">{session.hub}</span>
        </div>
        <button
          type="button"
          onClick={() => {
            clearSession()
            if (onSignOut) {
              onSignOut()
            } else {
              window.location.assign('/login')
            }
          }}
          className="inline-flex h-8 cursor-pointer items-center rounded-sm border border-border px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-surface hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          Sign Out
        </button>
        <button
          type="button"
          onClick={onToggleLive}
          disabled={loading}
          aria-pressed={!live}
          className="inline-flex h-8 items-center rounded-sm border border-border px-3 text-xs font-medium transition-colors hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50"
        >
          {live ? 'Pause Feed' : 'Resume Feed'}
        </button>
        <HoldButton
          label="Reset Demo"
          holdingLabel="Hold to reset"
          doneLabel="Resetting"
          onConfirm={onReset}
          disabled={loading || !permissions.canReset}
        />
        <button
          type="button"
          onClick={onOpenDispatch}
          disabled={!permissions.canDispatch}
          className="inline-flex h-8 items-center rounded-sm bg-signal px-3 text-xs font-medium text-signal-foreground transition-colors hover:bg-signal-hover focus-visible:outline-2 focus-visible:outline-offset-2 disabled:pointer-events-none disabled:opacity-40"
        >
          + Dispatch Shipment
        </button>
      </div>
    </header>
  )
}

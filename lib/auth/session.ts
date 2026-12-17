export type OperatorRole = 'ADMIN' | 'OPS' | 'AUDITOR'

export interface OperatorSession {
  operatorId: string
  role: OperatorRole
  roleLabel: string
  hub: string
  authenticatedAt: string
}

export interface RolePermissions {
  canDispatch: boolean
  canUpdateStatus: boolean
  canReset: boolean
}

export interface DemoPreset {
  id: string
  title: string
  summary: string
  operatorId: string
  accessKey: string
  role: OperatorRole
  roleLabel: string
  hub: string
}

export const SESSION_STORAGE_KEY = 'dm_scc_operator_session'
export const SESSION_COOKIE_NAME = 'dm_scc_session'

export const DEMO_PRESETS: DemoPreset[] = [
  {
    id: 'preset-admin',
    title: 'Fleet Commander (Admin)',
    summary: 'Full access: Dispatch, Update Status, Reset Demo',
    operatorId: 'commander@dundermifflin.in',
    accessKey: 'DM-CMD-01',
    role: 'ADMIN',
    roleLabel: 'Fleet Commander',
    hub: 'WH-BLR',
  },
  {
    id: 'preset-ops',
    title: 'Hub Dispatcher (Ops)',
    summary: 'Dispatch & Update Status; Reset Demo disabled',
    operatorId: 'dispatcher.blr@dundermifflin.in',
    accessKey: 'DM-OPS-02',
    role: 'OPS',
    roleLabel: 'Hub Dispatcher',
    hub: 'WH-BLR',
  },
  {
    id: 'preset-auditor',
    title: 'Compliance Auditor (Read-Only)',
    summary: 'Read-only Matrix, Event Ledger & CSV Export',
    operatorId: 'auditor@dundermifflin.in',
    accessKey: 'DM-AUD-03',
    role: 'AUDITOR',
    roleLabel: 'Compliance Auditor',
    hub: 'WH-CHN',
  },
]

export const DEFAULT_SESSION: OperatorSession = {
  operatorId: DEMO_PRESETS[0].operatorId,
  role: 'ADMIN',
  roleLabel: 'Fleet Commander',
  hub: 'WH-BLR',
  authenticatedAt: '',
}

export function getRolePermissions(role: OperatorRole): RolePermissions {
  switch (role) {
    case 'ADMIN':
      return { canDispatch: true, canUpdateStatus: true, canReset: true }
    case 'OPS':
      return { canDispatch: true, canUpdateStatus: true, canReset: false }
    case 'AUDITOR':
      return { canDispatch: false, canUpdateStatus: false, canReset: false }
  }
}

export function authenticateOperator(input: {
  operatorId: string
  accessKey: string
  hub?: string
}): { ok: true; session: OperatorSession } | { ok: false; error: string } {
  const operatorId = input.operatorId.trim()
  const accessKey = input.accessKey.trim()
  const hub = input.hub?.trim() || 'WH-BLR'

  if (!operatorId || operatorId.length < 3) {
    return { ok: false, error: 'Enter a valid Operator ID or email address.' }
  }
  if (!accessKey) {
    return { ok: false, error: 'Access Key is required to enter command.' }
  }

  const matchedPreset = DEMO_PRESETS.find(
    (p) => p.accessKey.toUpperCase() === accessKey.toUpperCase(),
  )

  if (matchedPreset) {
    return {
      ok: true,
      session: {
        operatorId,
        role: matchedPreset.role,
        roleLabel: matchedPreset.roleLabel,
        hub: input.hub?.trim() || matchedPreset.hub,
        authenticatedAt: new Date().toISOString(),
      },
    }
  }

  if (accessKey === 'dunder2026') {
    return {
      ok: true,
      session: {
        operatorId,
        role: 'ADMIN',
        roleLabel: 'Fleet Commander',
        hub,
        authenticatedAt: new Date().toISOString(),
      },
    }
  }

  return {
    ok: false,
    error:
      'Invalid Access Key. Use a valid operator key (DM-CMD-01, DM-OPS-02, DM-AUD-03) or select a demo preset below.',
  }
}

export function parseSessionValue(raw: string | null | undefined): OperatorSession | null {
  if (!raw) return null
  const attempt = (str: string): OperatorSession | null => {
    try {
      const parsed = JSON.parse(str) as Partial<OperatorSession>
      if (
        typeof parsed.operatorId === 'string' &&
        parsed.operatorId.trim().length > 0 &&
        (parsed.role === 'ADMIN' || parsed.role === 'OPS' || parsed.role === 'AUDITOR')
      ) {
        return {
          operatorId: parsed.operatorId,
          role: parsed.role,
          roleLabel:
            typeof parsed.roleLabel === 'string' && parsed.roleLabel
              ? parsed.roleLabel
              : parsed.role === 'ADMIN'
                ? 'Fleet Commander'
                : parsed.role === 'OPS'
                  ? 'Hub Dispatcher'
                  : 'Compliance Auditor',
          hub: typeof parsed.hub === 'string' && parsed.hub ? parsed.hub : 'WH-BLR',
          authenticatedAt:
            typeof parsed.authenticatedAt === 'string' ? parsed.authenticatedAt : '',
        }
      }
      return null
    } catch {
      return null
    }
  }

  const direct = attempt(raw)
  if (direct) return direct

  try {
    return attempt(decodeURIComponent(raw))
  } catch {
    return null
  }
}

export function saveSession(session: OperatorSession): void {
  if (typeof window === 'undefined') return
  const encoded = JSON.stringify(session)
  window.localStorage.setItem(SESSION_STORAGE_KEY, encoded)
  document.cookie = `${SESSION_COOKIE_NAME}=${encodeURIComponent(encoded)}; path=/; SameSite=Lax`
}

export function readSession(): OperatorSession | null {
  if (typeof window === 'undefined') return null
  const fromStorage = parseSessionValue(window.localStorage.getItem(SESSION_STORAGE_KEY))
  if (fromStorage) return fromStorage

  const cookiePrefix = `${SESSION_COOKIE_NAME}=`
  const cookieEntry = document.cookie
    .split(';')
    .map((c) => c.trim())
    .find((c) => c.startsWith(cookiePrefix))
  if (cookieEntry) {
    const fromCookie = parseSessionValue(cookieEntry.slice(cookiePrefix.length))
    if (fromCookie) return fromCookie
  }

  return null
}

export function clearSession(): void {
  if (typeof window === 'undefined') return
  window.localStorage.removeItem(SESSION_STORAGE_KEY)
  document.cookie = `${SESSION_COOKIE_NAME}=; max-age=0; path=/; SameSite=Lax`
}

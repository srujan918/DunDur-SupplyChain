'use client'

import { useCallback, useState } from 'react'

/**
 * Placeholder for the CP2-4 reroute engine. Records the request so the UI
 * can acknowledge it; swap `requestReroute` for the real call when it lands.
 */
export function useIntervention() {
  const [pendingId, setPendingId] = useState<string | null>(null)
  const requestReroute = useCallback((id: string) => setPendingId(id), [])
  const dismiss = useCallback(() => setPendingId(null), [])
  return { available: false, pendingId, requestReroute, dismiss }
}

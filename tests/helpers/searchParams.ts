import { useSyncExternalStore } from 'react'

/**
 * Stands in for Next's useSearchParams, which follows window.history.replaceState.
 * Use it in a vi.mock of next/navigation; put the address back with resetAddress() between tests.
 */
const listeners = new Set<() => void>()
const original = window.history.replaceState.bind(window.history)
window.history.replaceState = (...args: Parameters<History['replaceState']>) => {
  original(...args)
  listeners.forEach(l => l())
}

export function useSearchParams() {
  const search = useSyncExternalStore(l => { listeners.add(l); return () => listeners.delete(l) }, () => window.location.search)
  return new URLSearchParams(search)
}

export const resetAddress = (search = '') => original(null, '', window.location.pathname + search)

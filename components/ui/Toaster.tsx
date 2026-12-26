'use client'

import { useSyncExternalStore } from 'react'
import { CheckCircle2, X } from 'lucide-react'

interface Toast { id: number; text: string; silent: boolean }

const VISIBLE_MS = 4000
const NONE: Toast[] = []
let toasts: Toast[] = NONE
let nextId = 1
const listeners = new Set<() => void>()

const set = (next: Toast[]) => { toasts = next; listeners.forEach(l => l()) }
const dismiss = (id: number) => set(toasts.filter(t => t.id !== id))
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }

/**
 * A short "it worked" message in the corner, e.g. toast('Payment saved'). Only for success: a failure stays on the
 * page as an Alert until it is dealt with. `silent` skips the screen-reader announcement when the page itself
 * already announces the same thing.
 */
export function toast(text: string, { silent = false }: { silent?: boolean } = {}) {
  const id = nextId++
  set([...toasts.slice(-2), { id, text, silent }])
  setTimeout(() => dismiss(id), VISIBLE_MS)
}

/** Shows the messages. Rendered once, in the doctor layout, so a message survives moving to another page. */
export function Toaster() {
  const list = useSyncExternalStore(subscribe, () => toasts, () => NONE)
  return (
    <div className="toaster">
      {/* Always on the page, so a screen reader is already listening when a message arrives. */}
      <div role="status" className="sr-only">{list.filter(t => !t.silent).map(t => <p key={t.id}>{t.text}</p>)}</div>
      {list.map(t => (
        <div key={t.id} className="toast animate-fade-in">
          <CheckCircle2 size={18} aria-hidden="true" className="shrink-0" />
          <span aria-hidden="true" className="min-w-0 flex-1">{t.text}</span>
          <button type="button" onClick={() => dismiss(t.id)} aria-label="Dismiss message" className="toast-close"><X size={16} aria-hidden="true" /></button>
        </div>
      ))}
    </div>
  )
}

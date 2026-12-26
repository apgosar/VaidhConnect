'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Search, UserRound } from 'lucide-react'
import { Modal } from '@/components/ui/Modal'
import { navGroupsFor } from '@/components/doctor/nav'
import { can, type Role } from '@/lib/auth/access'

const OPEN_EVENT = 'quick-search:open'
/** Opens the quick search from anywhere in the doctor portal. */
export const openQuickSearch = () => window.dispatchEvent(new Event(OPEN_EVENT))

interface FoundPatient { id: string; name: string; phone: string }
interface Option { id: string; href: string; label: string; hint?: string; icon: React.ComponentType<{ size?: number; className?: string }> }

const MIN_LETTERS = 2

/** Ctrl+K (or Cmd+K): type a page or a patient's name, number or ID and press Enter to go there. */
export function QuickSearch({ role }: { role?: Role }) {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const show = () => setOpen(true)
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== 'k') return
      e.preventDefault()
      // Another dialog is open and may hold unsaved work: leave it alone.
      if (document.querySelector('[aria-modal="true"]')) return
      show()
    }
    window.addEventListener(OPEN_EVENT, show)
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener(OPEN_EVENT, show); window.removeEventListener('keydown', onKey) }
  }, [])
  // Mounted only while open, so it always starts empty.
  return open ? <SearchDialog role={role} onClose={() => setOpen(false)} /> : null
}

function SearchDialog({ role, onClose }: { role?: Role; onClose: () => void }) {
  const router = useRouter()
  const input = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  // The patients found, and the text they were found for: results for an older text are never shown.
  const [found, setFound] = useState<{ q: string; patients: FoundPatient[]; failed?: boolean }>({ q: '', patients: [] })

  const q = query.trim()
  const searchable = q.length >= MIN_LETTERS && can(role, 'patients:manage')

  useEffect(() => {
    if (!searchable) return
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/patients/search?q=${encodeURIComponent(q)}&limit=6`, { signal: controller.signal })
        if (!res.ok) throw new Error(String(res.status))
        setFound({ q, patients: (await res.json()).patients ?? [] })
      } catch {
        if (!controller.signal.aborted) setFound({ q, patients: [], failed: true })
      }
    }, 300)
    return () => { clearTimeout(timer); controller.abort() }
  }, [q, searchable])

  const current = searchable && found.q === q
  const pages: Option[] = navGroupsFor(role).flatMap(g => g.items)
    .filter(i => i.label.toLowerCase().includes(q.toLowerCase()))
    .map(i => ({ id: i.href, href: i.href, label: i.label, icon: i.icon }))
  const patients: Option[] = current
    ? found.patients.map(p => ({ id: p.id, href: `/doctor/patients/${p.id}`, label: p.name, hint: p.phone, icon: UserRound }))
    : []
  const options = [...pages, ...patients]
  const selected = Math.min(active, options.length - 1)

  const go = (o: Option) => { onClose(); router.push(o.href) }
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') { e.preventDefault(); if (options[selected]) go(options[selected]); return }
    if ((e.key !== 'ArrowDown' && e.key !== 'ArrowUp') || options.length === 0) return
    e.preventDefault()
    setActive((selected + (e.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length)
  }

  const status = searchable && !current ? 'Searching patients…'
    : current && found.failed ? 'Could not search patients. Please try again.'
    : options.length === 0 ? 'Nothing found'
    : q && q.length < MIN_LETTERS ? 'Type one more letter to search patients' : ''

  const row = (o: Option, i: number) => (
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events -- the search box handles the keys for the whole list
    <li key={o.id} id={`qs-${i}`} role="option" aria-selected={i === selected} className="quick-search-option" onMouseMove={() => setActive(i)} onClick={() => go(o)}>
      <o.icon size={17} className="shrink-0" />
      <span className="min-w-0 flex-1 truncate">{o.label}</span>
      {o.hint && <span className="shrink-0 text-xs font-tabular" style={{ color: 'var(--color-sage)' }}>{o.hint}</span>}
    </li>
  )

  return (
    <Modal open title="Quick search" onClose={onClose} initialFocus={input}>
      <div className="relative">
        <Search size={17} aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2" style={{ color: 'var(--color-sage)' }} />
        <input ref={input} className="form-input" style={{ paddingLeft: 40 }} placeholder="A page, or a patient's name or number" value={query}
          onChange={e => { setQuery(e.target.value); setActive(0) }} onKeyDown={onKeyDown}
          role="combobox" aria-label="Search pages and patients" aria-expanded={options.length > 0} aria-controls="qs-list" aria-autocomplete="list"
          aria-activedescendant={options[selected] ? `qs-${selected}` : undefined} autoComplete="off" />
      </div>
      <ul id="qs-list" role="listbox" aria-label="Results" className="-mx-2 max-h-80 overflow-y-auto">
        {options.map(row)}
      </ul>
      <p role="status" className="min-h-5 text-xs" style={{ color: 'var(--color-sage)' }}>{status}</p>
    </Modal>
  )
}

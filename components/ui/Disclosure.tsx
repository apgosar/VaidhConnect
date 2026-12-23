'use client'

import { useId, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { cx } from './cx'

/**
 * A row that opens to show what is inside when tapped, closed to begin with. While closed, `summary` says what has
 * been filled in, so nothing entered is ever out of sight.
 */
export function Disclosure({ title, summary, children }: { title: string; summary?: string; children: React.ReactNode }) {
  const id = useId()
  const [open, setOpen] = useState(false)
  return (
    <div>
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(o => !o)}
        className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-slate-50" style={{ minHeight: 48 }}>
        <span className="flex-1 min-w-0">
          <span className="block text-sm font-medium text-slate-800">{title}</span>
          {!open && summary && <span className="block truncate text-xs text-slate-600">{summary}</span>}
        </span>
        <ChevronDown size={18} aria-hidden="true" className={cx('shrink-0 text-slate-500 transition-transform', open && 'rotate-180')} />
      </button>
      <div id={id} hidden={!open} className="px-3 pb-3">{children}</div>
    </div>
  )
}

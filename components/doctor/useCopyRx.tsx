'use client'

import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import type { HistoryAppointment } from '@/components/doctor/AppointmentHistoryList'
import { copyFromVisit, undoFill } from '@/lib/pastRx'
import { rxFromStored, type RxContent } from '@/lib/rxContent'
import { formatDate } from '@/lib/slots'
import { readFailure, networkFailureText } from '@/lib/clientErrors'

/** Which visit the form was filled from, what that filled in, and what was there before. */
interface Copied { from: string; filled: Partial<RxContent>; before: RxContent }

/**
 * "Copy Rx" for a prescription form (the appointment page and Quick prescription): starts it from one of the same
 * patient's past visits. Nothing is saved or sent until the doctor does it.
 */
export function useCopyRx(rx: RxContent, setRx: Dispatch<SetStateAction<RxContent>>) {
  const [copied, setCopied] = useState<Copied | null>(null)
  const [copyingId, setCopyingId] = useState<string | null>(null)
  const [error, setError] = useState('')
  // The form may be typed in while the old prescription loads; what was typed by then counts.
  const latest = useRef(rx)
  useEffect(() => { latest.current = rx })
  // Goes up when the copy is called off, so one still loading is ignored when it arrives.
  const turn = useRef(0)

  // What each field held before this patient's prescriptions were copied in, while anything copied may still be in it
  // (an edited field stays here after Undo). For `discard`.
  const own = useRef<Partial<RxContent>>({})
  const forget = (fields: object) => { for (const f of Object.keys(fields)) delete own.current[f as keyof RxContent] }

  const stop = () => { turn.current++; setCopied(null); setCopyingId(null); setError('') }
  /** The form was saved or started again: nothing left to take back. */
  const clear = () => { stop(); own.current = {} }

  /** True when the form was filled in. */
  const copy = async (past: HistoryAppointment): Promise<boolean> => {
    const mine = ++turn.current
    setError(''); setCopyingId(past.id)
    try {
      const res = await fetch(`/api/appointments/${past.id}`)
      const failure = res.ok ? '' : await readFailure(res, 'Could not copy that prescription.')
      const a = res.ok ? (await res.json()).appointment : null
      if (mine !== turn.current) return false
      if (failure) { setError(failure); return false }
      // Copying a second visit replaces the first, so the two are never mixed.
      const now = latest.current
      const undone = copied ? undoFill(now, copied.filled, copied.before) : {}
      const before = { ...now, ...undone }
      const filled = copyFromVisit(before, rxFromStored(a?.prescription, a?.chiefComplaint))
      if (Object.keys(filled).length === 0) { setError('That prescription has nothing that can be copied.'); return false }
      forget(undone)
      const was = Object.fromEntries(Object.keys(filled).map(f => [f, before[f as keyof RxContent]]))
      own.current = { ...was, ...own.current }
      setRx({ ...before, ...filled })
      setCopied({ from: formatDate(past.startTime), filled, before })
      return true
    } catch {
      if (mine === turn.current) setError(networkFailureText())
      return false
    } finally {
      if (mine === turn.current) setCopyingId(null)
    }
  }

  /** Takes the copy back, except what the doctor has changed since. */
  const undo = () => {
    if (copied) {
      const undone = undoFill(rx, copied.filled, copied.before)
      forget(undone)
      setRx(prev => ({ ...prev, ...undone }))
    }
    stop()
  }

  /** Takes out everything copied, edited since or not: the form is now for a different patient. True if there was any. */
  const discard = (): boolean => {
    const was = own.current
    const any = Object.keys(was).length > 0
    if (any) setRx(prev => ({ ...prev, ...was }))
    clear()
    return any
  }

  return { copied, copyingId, error, copy, undo, discard, clear }
}

/** Above the form after a copy: where it came from, what was left out, and the way back. */
export function CopiedNotice({ copied, onUndo }: { copied: Copied | null; onUndo: () => void }) {
  if (!copied) return null
  return (
    <div role="status" className="flex flex-wrap items-center justify-between gap-x-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
      <p className="flex-1" style={{ minWidth: '12rem' }}>
        Copied from the visit on {copied.from}. Vitals, examination, test results and the follow-up date were not copied. Check it before sending.
      </p>
      <button type="button" className="btn btn-ghost btn-sm" onClick={onUndo}>Undo</button>
    </div>
  )
}

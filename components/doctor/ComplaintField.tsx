'use client'

import { useEffect, useState } from 'react'
import { format } from 'date-fns'
import { SuggestInput } from '@/components/ui/SuggestInput'
import { complaintAt, matchComplaints, replaceComplaint, type ComplaintUse } from '@/lib/complaints'
import { matchPastRx, pastRxLines, type PastRx } from '@/lib/pastRx'

const MAX = 500

/**
 * The chief complaint, with a dropdown of what this clinic has recorded before: the complaints themselves, then the
 * prescriptions written for them. Choosing a complaint writes only its name; choosing a prescription also hands it to
 * `onPickPast`. Several complaints can be written with commas between them: the dropdown is for the one being typed.
 */
export function ComplaintField({ id, value, onChange, onPickPast }: {
  id: string; value: string; onChange: (next: string) => void
  onPickPast: (past: PastRx, complaint: string) => void
}) {
  const [known, setKnown] = useState<ComplaintUse[]>([])
  const [past, setPast] = useState<PastRx[]>([])
  const [caret, setCaret] = useState(0)

  useEffect(() => {
    let live = true
    fetch('/api/prescriptions/complaints')
      .then(r => (r.ok ? r.json() : null))
      .then(d => {
        if (!live) return
        if (Array.isArray(d?.complaints)) setKnown(d.complaints)
        if (Array.isArray(d?.prescriptions)) setPast(d.prescriptions)
      })
      .catch(() => { /* suggestions are a convenience; typing carries on without them */ })
    return () => { live = false }
  }, [])

  const at = Math.min(caret, value.length)
  const typed = complaintAt(value, at).text
  const pastMatches = matchPastRx(past, typed, value)
  const names = matchComplaints(known, typed, pastMatches.length ? 3 : 8)

  const write = (complaint: string) => {
    const next = replaceComplaint(value, at, complaint)
    if (next.length <= MAX) onChange(next)
  }

  return (
    <SuggestInput
      id={id} multiline className="form-textarea" rows={2} maxLength={MAX} value={value}
      placeholder="Why the patient came, e.g. Fever and headache for 3 days"
      onChange={e => { setCaret(e.target.selectionStart ?? e.target.value.length); onChange(e.target.value) }}
      onSelect={e => setCaret(e.currentTarget.selectionStart ?? value.length)}
      suggestions={[
        ...names.map(c => ({ key: `name:${c.text}`, primary: c.text })),
        ...pastMatches.map(({ past: p }, i) => ({
          key: `past:${i}`, primary: p.complaint, details: pastRxLines(p),
          secondary: `${p.uses > 1 ? `Used ${p.uses} times, last` : 'Prescribed'} ${format(new Date(p.lastUsedMs), 'd MMM yyyy')}`,
        })),
      ]}
      onPick={key => {
        if (key.startsWith('name:')) { write(key.slice(5)); return }
        const hit = pastMatches[Number(key.slice(5))]
        // "Fever for 3 days" says more than the past "Fever": what is typed in full stays as it is.
        if (!typed.toLowerCase().startsWith(hit.complaint.toLowerCase())) write(hit.complaint)
        onPickPast(hit.past, hit.complaint)
      }}
      listLabel="Complaints and prescriptions recorded before"
    />
  )
}

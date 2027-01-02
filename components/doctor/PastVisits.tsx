'use client'

import { useEffect, useState } from 'react'
import AppointmentHistoryList, { pastVisits, type HistoryAppointment } from '@/components/doctor/AppointmentHistoryList'

const SHOWN_AT_FIRST = 3

/**
 * A patient's past visits beside a prescription being written, newest first, each with Copy Rx. Visits open in a new
 * tab so the prescription is not lost. Give it `key={patientId}`, so nothing of the last patient is ever shown.
 */
export function PastVisits({ patientId, onCopyRx, copyingId }: {
  patientId: string
  onCopyRx: (visit: HistoryAppointment) => void
  copyingId: string | null
}) {
  const [visits, setVisits] = useState<HistoryAppointment[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [all, setAll] = useState(false)

  useEffect(() => {
    let cancelled = false
    fetch(`/api/doctor/patients/${patientId}/history`)
      .then(r => { if (!r.ok) throw new Error('history'); return r.json() })
      .then(d => { if (!cancelled) setVisits(pastVisits(d.appointments ?? [])) })
      .catch(() => { if (!cancelled) setFailed(true) })
    return () => { cancelled = true }
  }, [patientId])

  return (
    <section className="space-y-3 border-t border-slate-200 pt-4" aria-labelledby="past-visits">
      <h3 id="past-visits" className="text-sm font-semibold text-slate-800">Past visits{visits?.length ? ` (${visits.length})` : ''}</h3>
      {failed ? <p className="text-sm text-slate-600">Could not load the past visits. You can still write the prescription.</p>
        : !visits ? <p role="status" className="text-sm text-slate-600">Loading past visits...</p>
        : visits.length === 0 ? <p className="text-sm text-slate-600">No past visits yet.</p>
        : <AppointmentHistoryList appointments={all ? visits : visits.slice(0, SHOWN_AT_FIRST)} onCopyRx={onCopyRx} copyingId={copyingId} newTab />}
      {!all && visits && visits.length > SHOWN_AT_FIRST && (
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAll(true)}>Show all {visits.length} visits</button>
      )}
    </section>
  )
}

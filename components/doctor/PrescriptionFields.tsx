'use client'

import { useEffect, useId, useState } from 'react'
import { isRemoteVisit } from '@/lib/rxSettings'
import { INVESTIGATION_CHOICES } from '@/lib/constants'
import { addDaysYmd } from '@/lib/time'
import type { RxContent } from '@/lib/rxContent'
import { MedicineList } from '@/components/doctor/MedicineList'
import { ComplaintField } from '@/components/doctor/ComplaintField'
import { fillFromPast, undoFill, type PastRx, type Treatment } from '@/lib/pastRx'
import { useRxOptions } from '@/components/doctor/useRxOptions'
import { MAX_VITAL_LENGTH, VITALS, cleanVitals, vitalsText } from '@/lib/vitals'
import { Disclosure } from '@/components/ui/Disclosure'
import { Chip, ChipRow } from '@/components/ui/Chip'

/** How soon the patient should come back, as one-tap choices next to the date. */
const FOLLOW_UP_CHOICES = [['3 days', 3], ['1 week', 7], ['1 month', 30], ['3 months', 90]] as const

/** "CBC, HbA1c" → ["CBC", "HbA1c"] */
const tokens = (s: string) => s.split(/[,\n]/).map(t => t.trim()).filter(Boolean)

/**
 * What a prescription says, from the consultation type and complaint to the medicines, advice and follow-up.
 * Vitals, history, investigations done and consultation type appear only when the clinic uses them (Settings).
 * One component for the appointment page and Quick prescription, so the two can never drift apart.
 * `baseDate` (YYYY-MM-DD) is the day the follow-up choices count from: the visit.
 */
export function PrescriptionFields({ value, onChange, baseDate, remote = false, photoOnly = false }: {
  value: RxContent
  onChange: (patch: Partial<RxContent>) => void
  baseDate: string
  /** A consultation by phone or video: starts with the clinic's teleconsultation option chosen, so the printout says so. */
  remote?: boolean
  /** The visit has a photo of a handwritten prescription: the patient gets only that, and these fields are clinic notes. */
  photoOnly?: boolean
}) {
  const uid = useId()
  const { advice: adviceList, settings } = useRxOptions()
  // A field the clinic has since turned off still shows on a prescription that already has it filled in, so nothing is hidden.
  // Once filled in, here or by a copy from a past visit, it stays while the doctor edits it.
  const filled = {
    vitals: !!cleanVitals(value.vitals), history: !!value.history, investigationsDone: !!value.investigationsDone, consultationType: !!value.consultationType,
  }
  const [had, setHad] = useState(filled)
  const fields = Object.keys(had) as (keyof typeof had)[]
  if (fields.some(f => filled[f] && !had[f])) setHad({ vitals: had.vitals || filled.vitals, history: had.history || filled.history, investigationsDone: had.investigationsDone || filled.investigationsDone, consultationType: had.consultationType || filled.consultationType })
  const shows = (field: keyof typeof had) => had[field] || !!settings?.[field]
  // Once, when the clinic's options arrive (the choices are not on screen before that). The doctor can still change or clear it.
  useEffect(() => {
    if (!remote || !settings?.consultationType || value.consultationType) return
    const option = settings.consultationTypes.find(t => isRemoteVisit({ consultationType: t }))
    if (option) onChange({ consultationType: option })
    // runs when the settings arrive, not on every edit
  }, [settings])
  // Likewise a consultation type that is no longer on the list.
  const typeList = settings?.consultationTypes ?? []
  const typeChoices = value.consultationType && !typeList.includes(value.consultationType) ? [...typeList, value.consultationType] : typeList
  // Advice already ticked on this prescription stays visible even if the clinic has since removed it from its list.
  const adviceChoices = [...adviceList, ...value.advice.filter(a => !adviceList.some(o => o.toLowerCase() === a.toLowerCase()))]
  const toggleAdvice = (a: string) => onChange({ advice: value.advice.includes(a) ? value.advice.filter(x => x !== a) : [...value.advice, a] })

  // The past prescription last chosen from the complaint box: what it filled in, and what was there before.
  const [fill, setFill] = useState<{ complaint: string; filled: Partial<Treatment>; before: Treatment; kept: boolean } | null>(null)
  const applyPast = (past: PastRx, complaint: string) => {
    const { patch, kept } = fillFromPast(value, past, fill?.filled)
    onChange(patch)
    setFill({ complaint, filled: { ...fill?.filled, ...patch }, before: fill?.before ?? value, kept: kept.length > 0 })
  }

  const hasTest = (t: string) => tokens(value.investigations).some(x => x.toLowerCase() === t.toLowerCase())
  const toggleTest = (t: string) => onChange({
    investigations: (hasTest(t) ? tokens(value.investigations).filter(x => x.toLowerCase() !== t.toLowerCase()) : [...tokens(value.investigations), t]).join(', '),
  })

  return (
    <>
      <p className="text-xs text-slate-500">{photoOnly ? 'All fields are optional. You can save with just the photo.' : 'All fields are optional. Fill in at least one to save the prescription.'}</p>

      {shows('consultationType') && (
        <div className="form-group">
          <p id={`${uid}-ct`} className="form-label">Consultation type</p>
          <div role="group" aria-labelledby={`${uid}-ct`} className="flex flex-wrap gap-1.5">
            {/* One at a time; tapping the chosen one again clears it */}
            {typeChoices.map(t => <Chip key={t} selected={value.consultationType === t} className="whitespace-normal text-left"
              onClick={() => onChange({ consultationType: value.consultationType === t ? '' : t })}>{t}</Chip>)}
          </div>
        </div>
      )}

      <div className="form-group">
        <label htmlFor={`${uid}-cc`} className="form-label">Chief complaint</label>
        <ComplaintField id={`${uid}-cc`} value={value.chiefComplaint} onChange={chiefComplaint => onChange({ chiefComplaint })} onPickPast={applyPast} />
        <div role="status">
          {fill && (
            <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
              <p className="flex-1" style={{ minWidth: '12rem' }}>
                Filled in from a past prescription for {fill.complaint}. Check the medicines and doses for this patient.
                {fill.kept && ' What you had already written was kept.'}
              </p>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => { onChange(undoFill(value, fill.filled, fill.before)); setFill(null) }}>Undo</button>
            </div>
          )}
        </div>
      </div>

      {(shows('history') || shows('vitals') || shows('investigationsDone')) && (
        // Closed until needed, so the form stays short; what is already filled in shows on the closed row.
        <div className="divide-y divide-slate-200 rounded-lg border border-slate-300 bg-white">
          {shows('history') && (
            <Disclosure title="History" summary={value.history.trim()}>
              <label htmlFor={`${uid}-hx`} className="sr-only">History details</label>
              <textarea id={`${uid}-hx`} className="form-textarea" value={value.history} onChange={e => onChange({ history: e.target.value })}
                placeholder="e.g. Diabetic for 5 years, allergic to penicillin" maxLength={2000} rows={2} />
            </Disclosure>
          )}
          {shows('vitals') && (
            <Disclosure title="Vitals" summary={vitalsText(value.vitals)}>
              <div role="group" aria-label="Vitals" className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {VITALS.map(v => (
                  <div key={v.key}>
                    <label htmlFor={`${uid}-v-${v.key}`} className="text-xs font-medium text-slate-600">{v.label} <span className="font-normal text-slate-500">({v.unit})</span></label>
                    <input id={`${uid}-v-${v.key}`} className="form-input" placeholder={v.placeholder} maxLength={MAX_VITAL_LENGTH} autoComplete="off"
                      // BP needs a "/", which a phone's number pad does not have
                      inputMode={v.key === 'bp' ? 'text' : 'decimal'}
                      value={value.vitals[v.key]} onChange={e => onChange({ vitals: { ...value.vitals, [v.key]: e.target.value } })} />
                  </div>
                ))}
              </div>
            </Disclosure>
          )}
          {shows('investigationsDone') && (
            <Disclosure title="Investigations done" summary={value.investigationsDone.trim()}>
              <label htmlFor={`${uid}-invd`} className="sr-only">Investigations done, with results</label>
              <textarea id={`${uid}-invd`} className="form-textarea" value={value.investigationsDone} onChange={e => onChange({ investigationsDone: e.target.value })}
                placeholder="Tests already done and their results, e.g. Hb 11.2, HbA1c 7.1" maxLength={1000} rows={2} />
            </Disclosure>
          )}
        </div>
      )}

      <div className="form-group">
        <label htmlFor={`${uid}-oe`} className="form-label">On examination (O/E)</label>
        <textarea id={`${uid}-oe`} className="form-textarea" value={value.onExamination} onChange={e => onChange({ onExamination: e.target.value })}
          placeholder={shows('vitals') ? 'e.g. Throat congested, chest clear' : 'e.g. BP 120/80 mmHg, pulse 76/min, SpO2 98%, temperature 99.2 F'} maxLength={1000} rows={2} />
      </div>

      <div className="form-group">
        <label htmlFor={`${uid}-dx`} className="form-label">Diagnosis</label>
        <textarea id={`${uid}-dx`} className="form-textarea" value={value.diagnosis} onChange={e => onChange({ diagnosis: e.target.value })}
          placeholder="e.g. Upper respiratory tract infection" rows={2} />
      </div>

      <MedicineList medicines={value.medicines} onChange={medicines => onChange({ medicines })} />

      <div className="form-group">
        <label htmlFor={`${uid}-inv`} className="form-label">Advised investigations</label>
        <textarea id={`${uid}-inv`} className="form-textarea" value={value.investigations} onChange={e => onChange({ investigations: e.target.value })}
          placeholder="Tap below, or type, e.g. CBC, fasting sugar, HbA1c" maxLength={1000} rows={2} />
        <ChipRow label="Common investigations">
          {INVESTIGATION_CHOICES.map(t => <Chip key={t} selected={hasTest(t)} onClick={() => toggleTest(t)}>{t}</Chip>)}
        </ChipRow>
      </div>

      <div className="form-group">
        <p id={`${uid}-adv`} className="form-label">Advice</p>
        {adviceChoices.length > 0 ? (
          <div role="group" aria-labelledby={`${uid}-adv`} className="flex flex-wrap gap-1.5">
            {adviceChoices.map(a => <Chip key={a} selected={value.advice.includes(a)} onClick={() => toggleAdvice(a)} className="whitespace-normal text-left">{a}</Chip>)}
          </div>
        ) : (
          <p className="text-xs text-slate-500">No ready-made advice yet. Add your own list in Settings, or type below.</p>
        )}
        <label htmlFor={`${uid}-adv-other`} className="sr-only">Other advice</label>
        <textarea id={`${uid}-adv-other`} className="form-textarea mt-2" value={value.adviceOther} onChange={e => onChange({ adviceOther: e.target.value })}
          placeholder="Anything else to advise this patient" maxLength={1000} rows={2} />
      </div>

      <div className="form-group">
        <label className="form-label" htmlFor={`${uid}-fu`}>Follow-up visit</label>
        <div className="flex flex-wrap items-center gap-2">
          <input id={`${uid}-fu`} type="date" className="form-input" style={{ maxWidth: '12rem' }} min={baseDate} value={value.followUpDate} onChange={e => onChange({ followUpDate: e.target.value })} />
          {value.followUpDate && <button type="button" className="btn btn-ghost btn-sm text-red-500" onClick={() => onChange({ followUpDate: '' })}>Clear</button>}
        </div>
        <ChipRow label="Follow-up after">
          {FOLLOW_UP_CHOICES.map(([label, n]) => <Chip key={label} selected={value.followUpDate === addDaysYmd(baseDate, n)} onClick={() => onChange({ followUpDate: addDaysYmd(baseDate, n) })}>{label}</Chip>)}
        </ChipRow>
        <p className="text-xs text-slate-500 mt-1">{photoOnly ? 'The patient gets a WhatsApp reminder the day before, with the date only.' : 'Printed on the prescription. The patient also gets a WhatsApp reminder the day before.'}</p>
      </div>

      <div className="form-group">
        <label htmlFor={`${uid}-notes`} className="form-label">Additional Notes</label>
        <textarea id={`${uid}-notes`} className="form-textarea" value={value.notes} onChange={e => onChange({ notes: e.target.value })}
          placeholder={photoOnly ? 'Anything else to note...' : 'Anything else for the patient...'} rows={2} />
      </div>
    </>
  )
}

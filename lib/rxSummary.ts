import type { Medicine } from './constants'
import { formatDateShortInTz } from './time'
import { vitalsText, type VitalsInput } from './vitals'

export interface RxSummaryLine { label: string; value: string }

/**
 * What the doctor noted in a prescription, as short lines for the patient's history, so the last visit can be
 * read at a glance without opening it. Only what was filled in; the diagnosis has its own badge there.
 * Clinical detail: give it only to users who may write prescriptions.
 */
export function rxSummary(rx: Record<string, unknown>): RxSummaryLine[] {
  const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
  const medicines = ((rx.medicines ?? []) as Medicine[]).filter(m => text(m.name))
    .map(m => [m.name, m.dosage, m.frequency, m.duration].map(text).filter(Boolean).join(' ')).join('; ')
  const followUp = text(rx.followUpDate)
  return [
    { label: 'History', value: text(rx.history) },
    { label: 'Vitals', value: vitalsText(rx.vitals as VitalsInput | null) },
    { label: 'Examination', value: text(rx.onExamination) },
    { label: 'Tests done', value: text(rx.investigationsDone) },
    { label: 'Medicines', value: medicines },
    { label: 'Tests advised', value: text(rx.investigations) },
    { label: 'Advice', value: [...(Array.isArray(rx.advice) ? rx.advice : []), rx.adviceOther].map(text).filter(Boolean).join('; ') },
    { label: 'Rx notes', value: text(rx.notes) },
    { label: 'Follow-up', value: /^\d{4}-\d{2}-\d{2}$/.test(followUp) ? formatDateShortInTz(new Date(`${followUp}T00:00:00Z`), 'UTC') : '' },
  ].filter(l => l.value)
}

/** The prescription part of a visit in the patient's history. `detailed` = the viewer may write prescriptions. */
export const historyPrescription = (id: string, rx: Record<string, unknown>, detailed: boolean) => ({
  id, diagnosis: (rx.diagnosis ?? null) as string | null, handwritten: rx.handwritten === true, details: detailed ? rxSummary(rx) : [],
})

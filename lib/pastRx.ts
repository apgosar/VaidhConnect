import type { Medicine } from './constants'
import type { RxContent } from './rxContent'
import { splitComplaints } from './complaints'

/**
 * The part of a past prescription that can be used again for another patient: the treatment. Vitals, history,
 * examination, results, notes and the follow-up date describe one patient, so they are never carried over.
 */
export type Treatment = Pick<RxContent, 'diagnosis' | 'medicines' | 'investigations' | 'advice' | 'adviceOther'>
export const TREATMENT_FIELDS = ['diagnosis', 'medicines', 'investigations', 'advice', 'adviceOther'] as const

export interface PastRx extends Treatment {
  /** The complaint it was written for, as it was typed. */
  complaint: string
  /** When it was last used, and how many times this same treatment was given for this complaint. */
  lastUsedMs: number
  uses: number
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
const blank = (field: string, value: Treatment[keyof Treatment]) =>
  field === 'medicines' ? !(value as Medicine[]).some(m => m.name.trim())
    : Array.isArray(value) ? value.length === 0 : !value.trim()

export const hasTreatment = (t: Treatment) => TREATMENT_FIELDS.some(f => !blank(f, t[f]))

/** Which of a past prescription's complaints fits what is typed. 0 is the best fit; null when none does. */
function fit(past: PastRx, typed: string): { complaint: string; rank: number } | null {
  let best: { complaint: string; rank: number } | null = null
  for (const complaint of splitComplaints(past.complaint)) {
    const c = complaint.toLowerCase()
    const rank = c === typed ? 0 : c.startsWith(typed) ? 1 : typed.startsWith(`${c} `) ? 2 : c.includes(` ${typed}`) ? 3 : -1
    if (rank >= 0 && (!best || rank < best.rank)) best = { complaint, rank }
  }
  return best
}

export interface PastRxMatch { past: PastRx; /** Its complaint that matched. */ complaint: string }

/** Past prescriptions for the complaint being typed: closest wording first, then those sharing the other complaints in the box, then the newest. */
export function matchPastRx(all: PastRx[], typed: string, wholeBox: string, limit = 8): PastRxMatch[] {
  const q = typed.trim().toLowerCase().replace(/\s+/g, ' ')
  if (q.length < 2) return []
  const inBox = new Set(splitComplaints(wholeBox).map(c => c.toLowerCase()))
  return all
    .flatMap(past => {
      const hit = fit(past, q)
      return hit ? [{ past, ...hit, shared: splitComplaints(past.complaint).filter(c => inBox.has(c.toLowerCase())).length }] : []
    })
    .sort((a, b) => a.rank - b.rank || b.shared - a.shared || b.past.lastUsedMs - a.past.lastUsedMs)
    .slice(0, limit)
    .map(({ past, complaint }) => ({ past, complaint }))
}

/** What the doctor sees before choosing it: one line per part that has something in it. */
export function pastRxLines(t: Treatment): string[] {
  const medicine = (m: Medicine) => {
    const how = m.taper ? m.taper.steps.map(s => [s.dose, s.frequency, `${s.days} days`].filter(Boolean).join(' ')).join(', then ')
      : [m.dosage, m.frequency, m.duration].filter(Boolean).join(', ')
    return how ? `${m.name} (${how})` : m.name
  }
  const advice = [...t.advice, t.adviceOther.trim()].filter(Boolean)
  return [
    t.diagnosis.trim() && `Diagnosis: ${t.diagnosis.trim()}`,
    t.medicines.length > 0 && `Medicines: ${t.medicines.map(medicine).join('; ')}`,
    t.investigations.trim() && `Investigations: ${t.investigations.trim()}`,
    advice.length > 0 && `Advice: ${advice.join('; ')}`,
  ].filter((l): l is string => !!l)
}

/**
 * Fills the form from a past prescription. Only empty fields are filled, or ones still exactly as the previous
 * choice left them (`lastFill`), so trying another one works and nothing the doctor typed is ever replaced.
 */
export function fillFromPast(rx: Treatment, past: Treatment, lastFill: Partial<Treatment> = {}) {
  const patch: Partial<Treatment> = {}
  const kept: (keyof Treatment)[] = []
  const set = <F extends keyof Treatment>(f: F, v: Treatment[F]) => { patch[f] = v }
  for (const f of TREATMENT_FIELDS) {
    const free = blank(f, rx[f]) || (f in lastFill && same(rx[f], lastFill[f]))
    if (free) { if (!blank(f, past[f]) || !blank(f, rx[f])) set(f, past[f]) }
    else if (!blank(f, past[f])) kept.push(f)
  }
  return { patch, kept }
}

/** Takes back what a choice filled in, except fields the doctor has changed since. */
export function undoFill<T extends Partial<RxContent>>(rx: T, filled: Partial<T>, before: T): Partial<T> {
  const patch: Partial<T> = {}
  for (const f of Object.keys(filled) as (keyof T)[]) if (same(rx[f], filled[f])) patch[f] = before[f]
  return patch
}

/**
 * "Copy Rx": the same patient's earlier prescription, to be repeated today with a few changes. Everything that was
 * prescribed is copied over what the form holds. Left out is what belongs to that day alone: vitals, examination,
 * test results and the follow-up date. Today's complaint stays if there is one. Empty when there is nothing to copy.
 */
export function copyFromVisit(rx: RxContent, past: RxContent): Partial<RxContent> {
  const patch: Partial<RxContent> = {}
  const set = <F extends keyof RxContent>(f: F, v: RxContent[F]) => { patch[f] = v }
  for (const f of ['history', ...TREATMENT_FIELDS, 'notes'] as const) if (!blank(f, past[f])) set(f, past[f])
  if (Object.keys(patch).length > 0 && !rx.chiefComplaint.trim() && past.chiefComplaint.trim()) set('chiefComplaint', past.chiefComplaint)
  return patch
}

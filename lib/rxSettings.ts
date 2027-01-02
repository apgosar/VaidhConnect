/** Which optional parts of a prescription the clinic uses (Settings → Prescription Fields). */
export interface RxSettings {
  vitals: boolean
  history: boolean
  investigationsDone: boolean
  consultationType: boolean
  /** What can be chosen as the consultation type, in order. */
  consultationTypes: string[]
}

export const DEFAULT_CONSULTATION_TYPES = ['At clinic', 'Teleconsultation', 'Home visit'] as const
export const MAX_CONSULTATION_TYPES = 10
export const MAX_CONSULTATION_TYPE_LENGTH = 60

const FLAGS = ['vitals', 'history', 'investigationsDone', 'consultationType'] as const

/** The clinic's choices; anything it has not decided yet is on, with the three usual consultation types. */
export function rxSettingsOrDefault(saved: unknown): RxSettings {
  const s = (saved && typeof saved === 'object' ? saved : {}) as Partial<RxSettings>
  return {
    vitals: s.vitals ?? true,
    history: s.history ?? true,
    investigationsDone: s.investigationsDone ?? true,
    consultationType: s.consultationType ?? true,
    consultationTypes: Array.isArray(s.consultationTypes)
      ? s.consultationTypes.filter((t): t is string => typeof t === 'string') : [...DEFAULT_CONSULTATION_TYPES],
  }
}

/** Checks settings sent by the browser. Returns what to store, or a sentence saying what is wrong. */
export function cleanRxSettings(input: unknown): RxSettings | string {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return 'The prescription field settings are not valid'
  const raw = input as Record<string, unknown>
  if (FLAGS.some(f => raw[f] !== undefined && typeof raw[f] !== 'boolean')) return 'The prescription field settings are not valid'
  if (raw.consultationTypes !== undefined && (!Array.isArray(raw.consultationTypes) || raw.consultationTypes.some(t => typeof t !== 'string'))) {
    return 'The prescription field settings are not valid'
  }
  const settings = rxSettingsOrDefault(raw)
  const types: string[] = []
  for (const item of settings.consultationTypes) {
    const t = item.trim().replace(/\s+/g, ' ')
    if (t && !types.some(x => x.toLowerCase() === t.toLowerCase())) types.push(t)
  }
  if (types.length > MAX_CONSULTATION_TYPES || types.some(t => t.length > MAX_CONSULTATION_TYPE_LENGTH)) {
    return `Consultation type can have at most ${MAX_CONSULTATION_TYPES} options of ${MAX_CONSULTATION_TYPE_LENGTH} characters each`
  }
  if (settings.consultationType && types.length === 0) return 'Add at least one consultation type, or turn that field off'
  return { ...settings, consultationTypes: types }
}

/** What a booked visit starts as: the clinic's own "at clinic" option. Undefined when it has none or does not use the field. */
export const bookingVisitType = (s: RxSettings): string | undefined =>
  s.consultationType ? s.consultationTypes.find(t => /clinic/i.test(t)) : undefined

/** What to call the kind of visit: what the doctor chose, else "Phone / video" for a quick prescription, else nothing. */
export const consultationLabel = (v: { consultationType?: string | null; visitType?: string | null }): string =>
  v.consultationType || (v.visitType === 'TELECONSULTATION' ? 'Phone / video' : '')

/** True for a visit held by phone or video. The doctor's own choice wins over how the visit was recorded. */
export const isRemoteVisit = (v: { consultationType?: string | null; visitType?: string | null }): boolean =>
  v.consultationType ? /tele|video|phone|online/i.test(v.consultationType) : v.visitType === 'TELECONSULTATION'

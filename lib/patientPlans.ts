/** A membership plan a clinic offers, e.g. "Happy Health Plan" / HHP (Settings → Patient Plans). A patient has one plan or none. */
export interface PatientPlan {
  /** Stored on the patient as `planId`, so renaming a plan updates it everywhere. */
  id: string
  name: string
  /** The short form shown beside a patient's name, e.g. "HHP". */
  code: string
  color: PlanColor
}

/** `solid` carries white text and marks the edge of a calendar card; `tint` is the card's background, under dark text. */
export const PLAN_COLORS = {
  violet: { label: 'Violet', solid: '#6D28D9', tint: '#EFE8FD' },
  blue: { label: 'Blue', solid: '#1D4ED8', tint: '#E4ECFD' },
  teal: { label: 'Teal', solid: '#0F766E', tint: '#DDF3F0' },
  orange: { label: 'Orange', solid: '#9A4A07', tint: '#FDEBD3' },
  pink: { label: 'Pink', solid: '#BE185D', tint: '#FCE4EF' },
} as const
export type PlanColor = keyof typeof PLAN_COLORS
export const PLAN_COLOR_KEYS = Object.keys(PLAN_COLORS) as PlanColor[]

export const MAX_PATIENT_PLANS = 10
export const MAX_PLAN_NAME_LENGTH = 60
export const MAX_PLAN_CODE_LENGTH = 10

const INVALID = 'The patient plans are not valid'
const isColor = (v: unknown): v is PlanColor => typeof v === 'string' && Object.hasOwn(PLAN_COLORS, v)
const tidy = (v: string) => v.trim().replace(/\s+/g, ' ')

/** The plans saved on the clinic profile; none until the clinic adds one. */
export function patientPlansOf(profile: object | null | undefined): PatientPlan[] {
  const saved = (profile as { patientPlans?: unknown } | null | undefined)?.patientPlans
  return Array.isArray(saved) ? saved.filter((p): p is PatientPlan => !!p && typeof p.id === 'string' && !!p.code && isColor(p.color)) : []
}

/** A patient's plan. Undefined for a normal patient, and for one whose plan the clinic has since removed. */
export const planOf = (plans: PatientPlan[], planId: unknown): PatientPlan | undefined =>
  typeof planId === 'string' ? plans.find(p => p.id === planId) : undefined

/** Checks plans sent by the browser. Returns what to store, or a sentence saying what is wrong. A row left completely blank is dropped. */
export function cleanPatientPlans(input: unknown): PatientPlan[] | string {
  if (!Array.isArray(input)) return INVALID
  const plans: PatientPlan[] = []
  for (const raw of input) {
    if (!raw || typeof raw !== 'object') return INVALID
    const { id, name, code, color } = raw as Record<string, unknown>
    if (typeof id !== 'string' || !/^[\w-]{1,64}$/.test(id) || typeof name !== 'string' || typeof code !== 'string' || !isColor(color)) return INVALID
    const plan = { id, name: tidy(name), code: tidy(code), color }
    if (!plan.name && !plan.code) continue
    if (!plan.name || !plan.code) return 'Give every patient plan both a name and a short code'
    if (plan.name.length > MAX_PLAN_NAME_LENGTH || plan.code.length > MAX_PLAN_CODE_LENGTH) {
      return `A patient plan's name can have at most ${MAX_PLAN_NAME_LENGTH} characters and its short code ${MAX_PLAN_CODE_LENGTH}`
    }
    if (plans.some(p => p.id === id)) return INVALID
    if (plans.some(p => p.code.toLowerCase() === plan.code.toLowerCase())) return `Two patient plans have the short code ${plan.code}. Give each its own.`
    plans.push(plan)
  }
  if (plans.length > MAX_PATIENT_PLANS) return `You can have at most ${MAX_PATIENT_PLANS} patient plans`
  return plans
}

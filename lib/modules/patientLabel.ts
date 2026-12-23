import { ageSex } from '../gender'
import { planOf, type PatientPlan } from '../patientPlans'

/**
 * "Asha 56F" for the doctor's WhatsApp schedule lists; just the name when the record has no age or gender.
 * A patient on one of the clinic's plans gets its short code too: "Asha 56F ⭐HHP" (WhatsApp cannot colour text).
 */
export function nameWithAgeSex(p: { name?: string; dob?: { toDate(): Date } | Date | null; gender?: unknown; planId?: unknown } | undefined, today: string, plans: PatientPlan[] = []): string {
  const name = p?.name || 'Unknown'
  const dob = p?.dob && typeof (p.dob as any).toDate === 'function' ? (p.dob as { toDate(): Date }).toDate() : (p?.dob as Date | null | undefined)
  const tag = ageSex(dob, p?.gender, today)
  const plan = planOf(plans, p?.planId)
  return [name, tag, plan && `⭐${plan.code}`].filter(Boolean).join(' ')
}

/** "Asha (HHP)" for a sentence in a message to the doctor; just the name for a patient without a plan. */
export function nameWithPlan(p: { name: string; planId?: unknown }, plans: PatientPlan[]): string {
  const plan = planOf(plans, p.planId)
  return plan ? `${p.name} (${plan.code})` : p.name
}

import { tenantDb } from '@/lib/db/tenant'
import type { Tenant } from '@/lib/tenant/types'
import type { Medicine } from '@/lib/constants'
import { taperTotalDays } from '@/lib/taper'
import { addDaysYmd, isValidYmd, ymdInTz } from '@/lib/time'
import { rememberMedicines } from '@/lib/modules/medicineCatalog'
import { rememberPrescription } from '@/lib/modules/complaintCatalog'
import { cleanVitals, type VitalsInput } from '@/lib/vitals'

export class PrescriptionError extends Error {
  constructor(public status: number, message: string) { super(message) }
}

export interface PrescriptionInput {
  appointmentId: string
  patientId: string
  /** Why the patient came. Updates the visit's chief complaint; leave undefined to keep what it already says. */
  chiefComplaint?: string | null
  /** At clinic, home visit and so on. Belongs to the visit too; leave undefined to keep what it already says. */
  consultationType?: string | null
  /** Past illnesses, surgeries, allergies: whatever the doctor asked about. */
  history?: string | null
  vitals?: VitalsInput | null
  /** Tests the patient has already had, with their results. */
  investigationsDone?: string | null
  /** Findings on examination: blood pressure, pulse, heart rate and so on. */
  onExamination?: string | null
  diagnosis?: string | null
  medicines: Medicine[]
  /** Tests the patient should get done. */
  investigations?: string | null
  /** Ticked items of the clinic's advice list, then anything else the doctor wrote. */
  advice?: string[]
  adviceOther?: string | null
  notes?: string | null
  /** Clinic-calendar date (YYYY-MM-DD) the patient should come back; null/empty = none. */
  followUpDate?: string | null
}

/**
 * Saves (or updates) the one prescription an appointment has. Used by the appointment page and by the
 * quick teleconsultation, so both validate and store a prescription the same way.
 */
export async function savePrescription(tenant: Tenant, input: PrescriptionInput) {
  const db = tenantDb(tenant)
  const { appointmentId, patientId, diagnosis, medicines, notes } = input
  const clean = (v?: string | null) => v?.trim() || null
  const followUpDate = input.followUpDate || null

  const appt = await db.col('appointments').doc(appointmentId).get()
  if (!appt.exists || appt.data()?.patientId !== patientId) {
    throw new PrescriptionError(400, 'Appointment and patient do not match')
  }

  // The follow-up must be a real date, no earlier than the visit itself, and not years away.
  if (followUpDate) {
    const visitDay = ymdInTz(appt.data()!.startTime.toDate(), tenant.timezone)
    if (!isValidYmd(followUpDate)) throw new PrescriptionError(400, 'Choose a valid follow-up date')
    if (followUpDate < visitDay) throw new PrescriptionError(400, 'The follow-up date cannot be before the visit')
    if (followUpDate > addDaysYmd(visitDay, 731)) throw new PrescriptionError(400, 'The follow-up date is too far away')
  }

  // Writing the prescription means the consultation has happened: a booked visit is marked done, so nobody has to tap Done.
  const visit: Record<string, unknown> = {}
  if (input.chiefComplaint !== undefined) visit.chiefComplaint = input.chiefComplaint?.trim() || null
  if (input.consultationType !== undefined) visit.consultationType = clean(input.consultationType)
  if (appt.data()?.status === 'BOOKED') visit.status = 'COMPLETED'
  if (Object.keys(visit).length) await appt.ref.update({ ...visit, updatedAt: new Date() })

  const existing = await db.col('prescriptions').where('appointmentId', '==', appointmentId).limit(1).get()
  const previous = existing.empty ? null : (existing.docs[0].data() as any)
  const now = new Date()
  // A tapering medicine states its length in its steps; keep the plain fields in step with it so
  // anything reading them (lists, search) still shows something sensible.
  const stored = medicines.map(m => m.taper
    ? { ...m, dosage: m.taper.steps[0].dose, frequency: 'Tapering', duration: `${taperTotalDays(m.taper.steps)} days` }
    : m)
  const data: Record<string, unknown> = {
    appointmentId, patientId, diagnosis: diagnosis ?? null, medicines: stored, notes: notes ?? null, followUpDate, updatedAt: now,
    history: clean(input.history), vitals: cleanVitals(input.vitals), investigationsDone: clean(input.investigationsDone),
    onExamination: clean(input.onExamination), investigations: clean(input.investigations),
    advice: (input.advice ?? []).map(a => a.trim()).filter(Boolean), adviceOther: clean(input.adviceOther),
  }
  // Saved with photos of a handwritten prescription on the visit: from now on the patient gets the photos, never these fields.
  // Decided on saving, so photos kept with older prescriptions (added as clinic records only) stay private.
  data.handwritten = !!appt.data()?.rxScans?.length
  // A new or changed follow-up date is a new reminder to send.
  if (followUpDate !== (previous?.followUpDate ?? null)) data.followUpReminderSent = false

  let id: string
  if (existing.empty) {
    const ref = db.col('prescriptions').doc()
    await ref.set({ ...data, createdAt: now })
    id = ref.id
  } else {
    await existing.docs[0].ref.update(data)
    id = existing.docs[0].id
  }

  // Remember the medicines for next time's suggestions. A failure here must never lose the prescription.
  await rememberMedicines(db, stored as any, (previous?.medicines ?? []).map((m: any) => m.name)).catch(e => console.error('[medicine-catalog]', e))

  const complaint = input.chiefComplaint !== undefined ? input.chiefComplaint : appt.data()?.chiefComplaint
  await rememberPrescription(db, id, complaint, data, now).catch(e => console.error('[complaint-catalog]', e))

  return { id, data }
}

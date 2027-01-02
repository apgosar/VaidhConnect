import { tenantDb } from '@/lib/db/tenant'
import type { Tenant } from '@/lib/tenant/types'
import type { Medicine } from '@/lib/constants'
import { rxHasContent } from '@/lib/rxContent'
import { savePrescription, type PrescriptionInput } from '@/lib/modules/prescriptions'
import { addScan, type StoredScan } from '@/lib/modules/rxScans'
import { deleteFile } from '@/lib/storage'
import { dobFromAge, ymdInTz } from '@/lib/time'
import type { Gender } from '@/lib/gender'
import type { VitalsInput } from '@/lib/vitals'

export { dobFromAge }

export class QuickConsultError extends Error {
  constructor(public status: number, message: string) { super(message) }
}

export interface QuickConsultInput {
  /** An existing patient on the clinic's books, or the details of a new one (age OR date of birth). */
  patientId?: string
  patient?: { name: string; phone: string; ageYears?: number; dob?: string; gender?: Gender }
  /** For a patient already on the books who has no gender recorded yet: it is saved on their record. */
  gender?: Gender
  /** Why the patient called; printed on the prescription. */
  chiefComplaint?: string | null
  consultationType?: string | null
  history?: string | null
  vitals?: VitalsInput | null
  investigationsDone?: string | null
  onExamination?: string | null
  diagnosis?: string | null
  medicines: Medicine[]
  investigations?: string | null
  advice?: string[]
  adviceOther?: string | null
  notes?: string | null
  followUpDate?: string | null
  /** Photos of a handwritten prescription, in page order. With any, the patient gets only the photos. */
  photos?: { size: number; data: Buffer }[]
}

/**
 * A consultation the doctor held away from the clinic (a call or video chat): find or add the patient,
 * record the consultation as a completed visit of its own, and save the prescription on it. Everything
 * that already works on a visit (PDF on the letterhead, WhatsApp, history, follow-up reminder) then
 * works unchanged, because it IS a visit. It never takes a booking slot: only BOOKED visits do.
 */
export async function createQuickConsult(tenant: Tenant, actorUid: string, input: QuickConsultInput, now = new Date()) {
  const db = tenantDb(tenant)
  const photos = input.photos ?? []
  if (!rxHasContent(input) && photos.length === 0) throw new QuickConsultError(400, 'Add a medicine, some advice or a diagnosis')

  let patientId: string
  let patientCreated = false
  if (input.patientId) {
    const snap = await db.col('patients').doc(input.patientId).get()
    if (!snap.exists) throw new QuickConsultError(404, 'Patient not found')
    patientId = snap.id
    if (input.gender && !snap.data()?.gender) await snap.ref.update({ gender: input.gender, updatedAt: now })
  } else if (input.patient) {
    const { name, phone, ageYears } = input.patient
    const today = ymdInTz(now, tenant.timezone)
    const dob = input.patient.dob || (ageYears !== undefined ? dobFromAge(ageYears, today) : undefined)
    if (!dob) throw new QuickConsultError(400, 'Enter the patient\'s age or date of birth')

    // The same person on the same number (typed again, or a returning patient) is the same record, however
    // their age was entered this time. Different people can share a phone, so the name has to match too.
    const sameNumber = await db.col('patients').where('phone', '==', phone).get()
    const match = sameNumber.docs.find(d => String(d.data().name ?? '').trim().toLowerCase() === name.trim().toLowerCase())
    if (match) {
      patientId = match.id
      if (input.patient.gender && !match.data().gender) await match.ref.update({ gender: input.patient.gender, updatedAt: now })
    } else {
      const ref = db.col('patients').doc()
      await ref.set({
        phone, name: name.trim(), dob: new Date(`${dob}T00:00:00Z`),
        // An age is an estimate; keep that visible so nobody mistakes it for a recorded birth date.
        ...(input.patient.dob ? {} : { dobApproximate: true }),
        ...(input.patient.gender ? { gender: input.patient.gender } : {}),
        medicalHistory: null, email: null,
        createdAt: now, updatedAt: now, createdBy: `staff:${actorUid}`,
      })
      patientId = ref.id
      patientCreated = true
    }
  } else {
    throw new QuickConsultError(400, 'Choose or add a patient')
  }

  const profile = await db.profile().get()
  const minutes = Number((profile.data() as any)?.slotDurationMins) || 15
  const apptRef = db.col('appointments').doc()
  await apptRef.set({
    patientId,
    doctorId: profile.id,
    startTime: now,
    endTime: new Date(now.getTime() + minutes * 60_000),
    status: 'COMPLETED',
    visitType: 'TELECONSULTATION',
    chiefComplaint: input.chiefComplaint?.trim() || null,
    consultationType: input.consultationType?.trim() || null,
    // Nothing to remind anyone about: the visit has already happened.
    reminderSent24h: true,
    reminderSent1h: true,
    createdBy: `staff:${actorUid}`,
    createdAt: now,
    updatedAt: now,
  })

  const rx: PrescriptionInput = {
    appointmentId: apptRef.id,
    patientId,
    chiefComplaint: input.chiefComplaint,
    history: input.history,
    vitals: input.vitals,
    investigationsDone: input.investigationsDone,
    onExamination: input.onExamination,
    diagnosis: input.diagnosis ?? null,
    medicines: input.medicines.filter(m => m.name.trim()),
    investigations: input.investigations,
    advice: input.advice,
    adviceOther: input.adviceOther,
    notes: input.notes ?? null,
    followUpDate: input.followUpDate ?? null,
  }
  let prescription
  const scans: StoredScan[] = []
  try {
    // Before the prescription: saving it with photos on the visit is what marks it handwritten.
    for (const photo of photos) scans.push(await addScan(tenant, apptRef.id, actorUid, photo))
    prescription = await savePrescription(tenant, rx)
  } catch (e) {
    // Do not leave a visit with no prescription behind (e.g. a follow-up date the clinic rejects), nor its photos, nor a patient made only for it.
    await Promise.all(scans.map(s => deleteFile(s.path).catch(() => {})))
    await apptRef.delete().catch(() => {})
    if (patientCreated) await db.col('patients').doc(patientId).delete().catch(() => {})
    throw e
  }

  return { appointmentId: apptRef.id, patientId, prescriptionId: prescription.id, patientCreated }
}

import { tenantDb } from '../db/tenant'
import { computeInsights, type Insights, type InsightAppointment, type InsightPatient, type Period } from '../insights'
import { patientPlansOf } from '../patientPlans'
import { tenantHasFeature } from '../tenant/features'
import type { Tenant } from '../tenant/types'
import { addDaysYmd, zonedToUtc } from '../time'

/**
 * Reads what the Insights page needs. Appointments from before the period are read too: without them a returning
 * patient cannot be told from a new one. Patients are read once and matched here rather than one read per visit.
 */
export async function loadInsights(tenant: Tenant, period: Period, now = new Date()): Promise<Insights> {
  const db = tenantDb(tenant)
  const end = zonedToUtc(addDaysYmd(period.to, 1), '00:00', tenant.timezone)
  const previousStart = zonedToUtc(period.previous.from, '00:00', tenant.timezone)

  const [profile, appointments, patients, payments] = await Promise.all([
    db.profile().get(),
    db.col('appointments').where('doctorId', '==', tenant.clinicId).where('startTime', '<', end)
      .select('patientId', 'startTime', 'status', 'visitType', 'consultationType', 'chiefComplaint', 'rescheduleCount').get(),
    db.col('patients').select('name', 'dob', 'gender', 'planId').get(),
    tenantHasFeature(tenant, 'payments')
      ? db.col('payments').where('paidAt', '>=', previousStart).where('paidAt', '<', end).select('amount', 'mode', 'paidAt').get()
      : null,
  ])

  return computeInsights({
    appointments: appointments.docs.map(d => ({ ...d.data(), startTime: d.data().startTime.toDate() }) as InsightAppointment),
    patients: patients.docs.map(d => {
      const p = d.data()
      return { id: d.id, name: p.name || 'Unnamed patient', dob: p.dob?.toDate?.() ?? null, gender: p.gender, planId: p.planId } as InsightPatient
    }),
    payments: payments && payments.docs.map(d => ({ amount: Number(d.data().amount) || 0, mode: String(d.data().mode ?? ''), paidAt: d.data().paidAt.toDate() })),
    plans: patientPlansOf(profile.data()),
    period,
    timezone: tenant.timezone,
    now,
  })
}

import { getTenant } from '@/lib/tenant/resolve'
import { tenantDb } from '@/lib/db/tenant'
import { getSession } from '@/lib/auth/session'
import { forbid } from '@/lib/auth/access'
import { apiError } from '@/lib/errors'

export const dynamic = 'force-dynamic'

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const tenant = await getTenant()
    if (!tenant) return apiError('CLINIC_NOT_FOUND')
    const db = tenantDb(tenant)

    const session = await getSession()
    if (!session?.uid) return apiError('UNAUTHORIZED')

    const denied = forbid(session, 'appointments:manage')
    if (denied) return denied

    const { id: patientId } = await params
    if (!patientId) {
      return Response.json({ error: 'Patient ID is required' }, { status: 400 })
    }

    const patientDoc = await db.col('patients').doc(patientId).get()
    if (!patientDoc.exists) {
      return Response.json({ error: 'Patient not found' }, { status: 404 })
    }

    // Fetch without orderBy and sort in memory to avoid composite index requirements
    const appointmentsSnap = await db
      .col('appointments')
      .where('patientId', '==', patientId)
      .get()

    const appointments = await Promise.all(
      appointmentsSnap.docs.map(async (doc) => {
        const aptData = doc.data()
        const [rxSnap, paySnap] = await Promise.all([
          db.col('prescriptions').where('appointmentId', '==', doc.id).limit(1).get(),
          db.col('payments').where('appointmentId', '==', doc.id).limit(1).get(),
        ])

        let prescription: { id: string; diagnosis?: string | null } | null = null
        if (!rxSnap.empty) {
          const rx = rxSnap.docs[0].data()
          prescription = {
            id: rxSnap.docs[0].id,
            diagnosis: rx.diagnosis ?? null,
          }
        }

        let payment: { id: string; amount: number | string; mode?: string | null; paidAt?: string | null } | null = null
        if (!paySnap.empty) {
          const pay = paySnap.docs[0].data()
          payment = {
            id: paySnap.docs[0].id,
            amount: pay.amount,
            mode: pay.mode ?? null,
            paidAt: pay.paidAt?.toDate()?.toISOString() ?? null,
          }
        }

        return {
          id: doc.id,
          startTime: aptData.startTime?.toDate()?.toISOString() ?? '',
          endTime: aptData.endTime?.toDate()?.toISOString() ?? null,
          status: aptData.status as string,
          visitType: aptData.visitType ?? null,
          consultationType: aptData.consultationType ?? null,
          chiefComplaint: aptData.chiefComplaint ?? null,
          consultationNotes: aptData.consultationNotes ?? null,
          prescription,
          payment,
        }
      })
    )

    appointments.sort((a, b) => {
      const ta = a.startTime ? new Date(a.startTime).getTime() : 0
      const tb = b.startTime ? new Date(b.startTime).getTime() : 0
      return tb - ta
    })

    return Response.json({ appointments })
  } catch (error) {
    console.error('[doctor-patient-history]', error)
    return apiError('SERVER_ERROR')
  }
}

import { getTenant } from '@/lib/tenant/resolve'
import { tenantDb } from '@/lib/db/tenant'
import { getSession } from '@/lib/auth/session'
import { forbid } from '@/lib/auth/access'
import { type NextRequest } from 'next/server'
import { apiError } from '@/lib/errors'
import { computeAge, formatDateOnly } from '@/lib/slots'
import { patientPlansOf, planOf } from '@/lib/patientPlans'
import { getUndeliverableWhatsAppPhones, isPatientWhatsAppUndeliverable } from '@/lib/whatsappStatus'

type SortKey = 'newest' | 'recent_visit' | 'most_visits' | 'name_asc' | 'name_desc'
type FilterKey = 'all' | 'recent_30d' | 'inactive_90d' | 'never_visited' | 'upcoming'

function csvEscape(value: unknown): string {
  const str = value == null ? '' : String(value)
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

export async function GET(request: NextRequest) {
  try {
    const tenant = await getTenant()
    if (!tenant) return apiError('CLINIC_NOT_FOUND')
    const db = tenantDb(tenant)
    const session = await getSession()
    if (!session?.uid) {
      return apiError('UNAUTHORIZED')
    }
    const denied = forbid(session, 'patients:manage')
    if (denied) return denied

    const params = request.nextUrl.searchParams
    const q = (params.get('q') ?? '').trim()
    const sort = (params.get('sort') ?? 'newest') as SortKey
    const filter = (params.get('filter') ?? 'all') as FilterKey
    const planFilter = params.get('plan')
    const exportFormat = params.get('export')
    const page = Math.max(1, parseInt(params.get('page') ?? '1') || 1)
    const limitParam = params.get('limit')
    const limit = Math.min(100, Math.max(1, limitParam ? parseInt(limitParam) || 20 : 20))
    const skip = (page - 1) * limit

    // Fetch patients, lightweight appointments projection, and undeliverable WhatsApp numbers in parallel
    const [patientsSnap, appointmentsSnap, undeliverablePhones, profileSnap] = await Promise.all([
      db.col('patients').orderBy('createdAt', 'desc').get(),
      db.col('appointments').select('patientId', 'startTime', 'status').get(),
      getUndeliverableWhatsAppPhones(db),
      db.profile().get(),
    ])
    const plans = patientPlansOf(profileSnap.data())

    const now = new Date()
    const nowMs = now.getTime()
    const thirtyDaysAgoMs = nowMs - 30 * 24 * 60 * 60 * 1000
    const ninetyDaysAgoMs = nowMs - 90 * 24 * 60 * 60 * 1000

    // Aggregate visit count, last visit, and next upcoming visit per patient
    const statsByPatient = new Map<
      string,
      { count: number; lastVisitMs: number | null; nextVisitMs: number | null }
    >()

    for (const doc of appointmentsSnap.docs) {
      const data = doc.data() as any
      const pid = data.patientId as string | undefined
      if (!pid || data.status === 'CANCELLED') continue

      const startMs: number | null = data.startTime?.toDate?.()?.getTime?.() ?? null
      let entry = statsByPatient.get(pid)
      if (!entry) {
        entry = { count: 0, lastVisitMs: null, nextVisitMs: null }
        statsByPatient.set(pid, entry)
      }

      entry.count += 1

      if (startMs !== null) {
        if (data.status === 'COMPLETED' || startMs <= nowMs) {
          if (entry.lastVisitMs === null || startMs > entry.lastVisitMs) {
            entry.lastVisitMs = startMs
          }
        }
        if (data.status === 'BOOKED' && startMs > nowMs) {
          if (entry.nextVisitMs === null || startMs < entry.nextVisitMs) {
            entry.nextVisitMs = startMs
          }
        }
      }
    }

    let allPatients = patientsSnap.docs.map((doc: any) => {
      const data = doc.data()
      const stats = statsByPatient.get(doc.id) ?? { count: 0, lastVisitMs: null, nextVisitMs: null }
      const patCode = `PAT-${doc.id.slice(-6).toUpperCase()}`
      return {
        id: doc.id,
        patCode,
        name: (data.name ?? '') as string,
        phone: (data.phone ?? '') as string,
        dob: data.dob?.toDate?.() ?? null,
        gender: (data.gender ?? null) as string | null,
        medicalHistory: (data.medicalHistory ?? null) as string | null,
        email: (data.email ?? null) as string | null,
        plan: planOf(plans, data.planId) ?? null,
        createdAtMs: data.createdAt?.toDate?.()?.getTime?.() ?? 0,
        lastVisitMs: stats.lastVisitMs,
        nextVisitMs: stats.nextVisitMs,
        lastVisit: stats.lastVisitMs !== null ? new Date(stats.lastVisitMs).toISOString() : null,
        nextVisit: stats.nextVisitMs !== null ? new Date(stats.nextVisitMs).toISOString() : null,
        whatsappUndeliverable: isPatientWhatsAppUndeliverable(
          { phone: data.phone, whatsappUndeliverable: data.whatsappUndeliverable },
          undeliverablePhones
        ),
        _count: { appointments: stats.count },
      }
    })

    const totalAll = allPatients.length

    // Search by name, phone, or PAT-XXXXXX patient ID
    if (q.length >= 1) {
      const lowerQ = q.toLowerCase()
      const strippedDigits = q.replace(/[\s\-()]/g, '')
      allPatients = allPatients.filter((p) => {
        if (p.name.toLowerCase().includes(lowerQ)) return true
        if (p.phone.includes(q) || (strippedDigits.length >= 3 && p.phone.includes(strippedDigits))) return true
        if (p.patCode.toLowerCase().includes(lowerQ) || p.id.toLowerCase().includes(lowerQ)) return true
        return false
      })
    }

    // One of the clinic's plans; combines with the search and the quick filter
    if (planFilter) allPatients = allPatients.filter((p) => p.plan?.id === planFilter)

    // Apply quick filter
    if (filter === 'recent_30d') {
      allPatients = allPatients.filter((p) => p.lastVisitMs !== null && p.lastVisitMs >= thirtyDaysAgoMs)
    } else if (filter === 'inactive_90d') {
      allPatients = allPatients.filter(
        (p) => p.lastVisitMs !== null && p.lastVisitMs < ninetyDaysAgoMs && p.nextVisitMs === null
      )
    } else if (filter === 'never_visited') {
      allPatients = allPatients.filter((p) => p._count.appointments === 0)
    } else if (filter === 'upcoming') {
      allPatients = allPatients.filter((p) => p.nextVisitMs !== null)
    }

    // Apply sort
    switch (sort) {
      case 'name_asc':
        allPatients.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
        break
      case 'name_desc':
        allPatients.sort((a, b) => b.name.localeCompare(a.name, undefined, { sensitivity: 'base' }))
        break
      case 'recent_visit':
        allPatients.sort((a, b) => {
          if (a.lastVisitMs === null && b.lastVisitMs === null) return b.createdAtMs - a.createdAtMs
          if (a.lastVisitMs === null) return 1
          if (b.lastVisitMs === null) return -1
          return b.lastVisitMs - a.lastVisitMs
        })
        break
      case 'most_visits':
        allPatients.sort((a, b) => {
          if (b._count.appointments !== a._count.appointments) {
            return b._count.appointments - a._count.appointments
          }
          return (b.lastVisitMs ?? 0) - (a.lastVisitMs ?? 0)
        })
        break
      case 'newest':
      default:
        allPatients.sort((a, b) => b.createdAtMs - a.createdAtMs)
        break
    }

    // CSV export of the full filtered & sorted list
    if (exportFormat === 'csv') {
      const header = [
        'Patient ID',
        'Name',
        'Phone',
        'Age',
        'Gender',
        'Plan',
        'Email',
        'Total Visits',
        'Last Visit',
        'Upcoming Visit',
        'Medical History',
      ].join(',')

      const rows = allPatients.map((p) => {
        const age = p.dob ? computeAge(p.dob) : ''
        const lastVisitStr = p.lastVisit ? formatDateOnly(p.lastVisit) : ''
        const nextVisitStr = p.nextVisit ? formatDateOnly(p.nextVisit) : ''
        return [
          p.patCode,
          p.name,
          p.phone,
          age,
          p.gender ?? '',
          p.plan?.code ?? '',
          p.email ?? '',
          p._count.appointments,
          lastVisitStr,
          nextVisitStr,
          p.medicalHistory ?? '',
        ]
          .map(csvEscape)
          .join(',')
      })

      const csvContent = '\uFEFF' + [header, ...rows].join('\r\n')
      const dateStr = now.toISOString().slice(0, 10)
      return new Response(csvContent, {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="patients-${dateStr}.csv"`,
        },
      })
    }

    const total = allPatients.length
    const paginatedPatients = allPatients.slice(skip, skip + limit).map(({
      createdAtMs: _c,
      lastVisitMs: _l,
      nextVisitMs: _n,
      patCode: _p,
      ...rest
    }) => rest)

    return Response.json({ patients: paginatedPatients, total, totalAll })
  } catch (error) {
    console.error('[patient-search]', error)
    return apiError('SERVER_ERROR')
  }
}

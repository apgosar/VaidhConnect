import { getSession } from '@/lib/auth/session'
import { getTenant } from '@/lib/tenant/resolve'
import { tenantDb } from '@/lib/db/tenant'
import { notFound } from 'next/navigation'
import { dayBoundsInTz, formatTimeInTz, hourInTz, ymdInTz } from '@/lib/time'
import { daySchedule, upNext, type VisitStage } from '@/lib/daySchedule'
import { formatDate, formatDateOnly, formatBlockRangeForDay, isMultiDayBlock, durationLabel } from '@/lib/slots'
import { ageSex } from '@/lib/gender'
import { DoctorPageHeader } from '@/components/doctor/DoctorPageHeader'
import { LangText } from '@/components/ui/LangText'
import { ContactButtons } from '@/components/doctor/ContactButtons'
import { WhatsAppWarningBadge } from '@/components/doctor/WhatsAppWarningBadge'
import { PlanBadge } from '@/components/doctor/PlanBadge'
import { VisitTypeIcon, visitTypeLabel } from '@/components/doctor/VisitType'
import { patientPlansOf, planOf } from '@/lib/patientPlans'
import { getUndeliverableWhatsAppPhones, isPatientWhatsAppUndeliverable } from '@/lib/whatsappStatus'
import Link from 'next/link'
import { Calendar, Users, CheckCircle2, Clock, ChevronRight, CalendarOff, FilePlus2, Pill, CreditCard } from 'lucide-react'
import { can } from '@/lib/auth/access'
import type { Metadata } from 'next'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Dashboard' }

const STAGE: Record<VisitStage, { label: string; badge: string }> = {
  done: { label: 'Done', badge: 'badge-green' },
  'no-show': { label: 'No show', badge: 'badge-red' },
  now: { label: 'Now', badge: 'badge-gold' },
  next: { label: 'Next', badge: 'badge-gold' },
  booked: { label: 'Booked', badge: 'badge-gray' },
  overdue: { label: 'Not marked done', badge: 'badge-red' },
}

export default async function DoctorDashboard() {
  const session = await getSession()
  const doctorId = session ? (await getTenant())?.clinicId : undefined
  if (!doctorId) return null
  const tenant = await getTenant()
  if (!tenant) notFound()
  const db = tenantDb(tenant)

  const today = new Date()
  const { start: todayStart, end: todayEnd } = dayBoundsInTz(today, tenant.timezone)
  const weekEnd = dayBoundsInTz(new Date(today.getTime() + 7 * 86_400_000), tenant.timezone).end

  // Run queries
  // Every visit of the day whatever its status, so the finished ones stay on the timeline.
  const todayApptsSnap = await db.col('appointments')
    .where('doctorId', '==', doctorId)
    .where('startTime', '>=', todayStart)
    .where('startTime', '<=', todayEnd)
    .orderBy('startTime', 'asc')
    .get()

  const upcomingApptsSnap = await db.col('appointments')
    .where('doctorId', '==', doctorId)
    .where('status', '==', 'BOOKED')
    .where('startTime', '>', todayEnd)
    .orderBy('startTime', 'asc')
    .limit(10)
    .get()

  // Firestore only allows an inequality filter on one field, so blocks
  // starting before today (but still running into it, e.g. an overnight
  // block) are caught by filtering endTime in memory below.
  const blockedTodaySnap = await db.col('blocked_slots')
    .where('doctorId', '==', doctorId)
    .where('startTime', '<=', todayEnd)
    .get()

  const patientsCountSnap = await db.col('patients').count().get()
  const doctorDoc = await db.profile().get()
  const plans = patientPlansOf(doctorDoc.data())
  const undeliverablePhones = await getUndeliverableWhatsAppPhones(db)

  // Process today's appointments (manually join relations)
  const todayApptsDocs = daySchedule(todayApptsSnap.docs
    .map((doc: any) => ({ id: doc.id, ...doc.data(), startTime: doc.data().startTime?.toDate(), endTime: doc.data().endTime?.toDate() })), today)

  const todayAppts = await Promise.all(todayApptsDocs.map(async (apt: any) => {
    let patient = null
    let prescription = null
    let payment = null

    if (apt.patientId) {
      const pDoc = await db.col('patients').doc(apt.patientId).get()
      if (pDoc.exists) {
        const pd = pDoc.data() as any
        patient = {
          id: pDoc.id,
          name: pd.name,
          phone: pd.phone,
          dob: pd.dob?.toDate(),
          gender: pd.gender,
          plan: planOf(plans, pd.planId),
          whatsappUndeliverable: isPatientWhatsAppUndeliverable(
            { phone: pd.phone, whatsappUndeliverable: pd.whatsappUndeliverable },
            undeliverablePhones
          ),
        }
      }
    }

    const rxSnap = await db.col('prescriptions').where('appointmentId', '==', apt.id).limit(1).get()
    if (!rxSnap.empty) {
      prescription = { id: rxSnap.docs[0].id }
    }

    const paySnap = await db.col('payments').where('appointmentId', '==', apt.id).limit(1).get()
    if (!paySnap.empty) {
      payment = { id: paySnap.docs[0].id }
    }

    return { ...apt, patient, prescription, payment }
  }))

  // Process upcoming appointments
  const upcomingApptsDocs = upcomingApptsSnap.docs
    .map((doc: any) => ({ id: doc.id, ...doc.data(), startTime: doc.data().startTime?.toDate(), endTime: doc.data().endTime?.toDate() }))
    .filter((a: any) => a.startTime <= weekEnd)
    
  const upcomingAppts = await Promise.all(upcomingApptsDocs.map(async (apt: any) => {
    let patient = null
    if (apt.patientId) {
      const pDoc = await db.col('patients').doc(apt.patientId).get()
      if (pDoc.exists) {
        const pd = pDoc.data() as any
        patient = {
          id: pDoc.id,
          name: pd?.name,
          plan: planOf(plans, pd?.planId),
          whatsappUndeliverable: isPatientWhatsAppUndeliverable(
            { phone: pd?.phone, whatsappUndeliverable: pd?.whatsappUndeliverable },
            undeliverablePhones
          ),
        }
      }
    }
    return { ...apt, patient }
  }))

  const completedToday = todayAppts.filter(a => a.stage === 'done').length
  const next = upNext(todayAppts)

  const blockedToday = blockedTodaySnap.docs
    .map((doc: any) => ({ id: doc.id, ...doc.data(), startTime: doc.data().startTime?.toDate(), endTime: doc.data().endTime?.toDate() }))
    .filter((b: any) => b.endTime >= todayStart)
    .sort((a: any, b: any) => a.startTime.getTime() - b.startTime.getTime())

  const totalPatients = patientsCountSnap.data().count
  const doctorProfile = doctorDoc.exists ? doctorDoc.data() : null

  const hour = hourInTz(today, tenant.timezone)
  const greeting = hour < 12 ? 'Morning' : hour < 17 ? 'Afternoon' : 'Evening'

  const rawName = doctorProfile?.name || session?.name || 'Doctor'
  const cleanName = rawName.replace(/^Dr\.?\s*/i, '')
  const firstName = cleanName.split(' ')[0]
  const canPrescribe = can(session?.role, 'prescriptions:manage')
  // Straight to the job: the doctor writes the prescription, the front desk takes the payment
  const visitHref = (id: string) => `/doctor/appointments/${id}?tab=${canPrescribe ? 'prescription' : 'payment'}`
  const ageSexOf = (patient: any) => ageSex(patient?.dob, patient?.gender, ymdInTz(today, tenant.timezone))

  // Each card opens the list behind its number.
  const stats = [
    { label: 'Visits today', value: todayAppts.length, icon: Calendar, href: '#todays-schedule' },
    { label: 'Completed', value: completedToday, icon: CheckCircle2, href: '#todays-schedule' },
    { label: 'Next 7 days', value: upcomingAppts.length, icon: Clock, href: upcomingAppts.length > 0 ? '#upcoming' : '/doctor/calendar' },
    { label: 'Total patients', value: totalPatients, icon: Users, href: '/doctor/patients' },
  ]

  return (
    <div className="space-y-5 animate-fade-in">
      <DoctorPageHeader
        title={<>Good {greeting}, Dr. {firstName}&nbsp;<span aria-hidden="true">🌿</span></>}
        subtitle={formatDateOnly(today)}
        actions={canPrescribe && (
          <Link href="/doctor/quick-prescription" className="btn btn-outline" title="For a phone or video consultation, without a booked visit">
            <FilePlus2 size={16} aria-hidden="true" /> Quick prescription
          </Link>
        )}
      />

      {/* ── Next patient ─────────────────────────────────── */}
      {next && (
        <section aria-labelledby="next-patient" className="card p-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-4" style={{ borderColor: 'var(--color-gold)', background: 'color-mix(in srgb, var(--color-gold) 10%, #FFFEF9)' }}>
          <div className="min-w-0">
            <h2 id="next-patient" className="text-sm font-semibold font-tabular" style={{ color: 'var(--color-link)' }}>
              {next.stage === 'now' ? 'Now' : 'Next patient'}, {formatTimeInTz(next.startTime, tenant.timezone)}
              {durationLabel(next.startTime, next.endTime) && ` · ${durationLabel(next.startTime, next.endTime)}`} · {visitTypeLabel(next)}
            </h2>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-lg font-bold" style={{ color: 'var(--color-charcoal)' }}>
              <span className="flex min-w-0 items-center gap-1.5"><VisitTypeIcon visit={next} size={18} decorative /><LangText>{next.patient?.name ?? 'Unknown'}</LangText></span>
              {ageSexOf(next.patient) && <span className="text-base font-normal" style={{ color: 'var(--color-sage)' }}>{ageSexOf(next.patient)}</span>}
              <PlanBadge plan={next.patient?.plan} />
              {next.patient?.whatsappUndeliverable && <WhatsAppWarningBadge variant="compact" />}
            </p>
            {next.chiefComplaint && <p className="mt-0.5 text-sm" style={{ color: 'var(--color-charcoal-mid)' }}><LangText>{next.chiefComplaint}</LangText></p>}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <ContactButtons phone={next.patient?.phone} name={next.patient?.name} />
            <Link href={visitHref(next.id)} className="btn btn-primary">
              {canPrescribe ? <><Pill size={16} aria-hidden="true" /> {next.prescription ? 'Open prescription' : 'Write prescription'}</> : <><CreditCard size={16} aria-hidden="true" /> {next.payment ? 'Open payment' : 'Take payment'}</>}
            </Link>
          </div>
        </section>
      )}

      {/* ── Stat Cards ───────────────────────────────────── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {stats.map(({ label, value, icon: Icon, href }) => (
          <Link key={label} href={href} className="card-data px-4 py-3 flex items-center gap-3 transition-shadow hover:shadow-md" aria-label={`${label}: ${value}`}>
            <Icon size={18} aria-hidden="true" className="shrink-0" style={{ color: 'var(--color-forest)' }} />
            <span className="text-xl font-bold font-tabular leading-none" style={{ color: 'var(--color-charcoal)' }}>{value}</span>
            <span className="min-w-0 text-xs leading-tight" style={{ color: 'var(--color-sage)' }}>{label}</span>
          </Link>
        ))}
      </div>

      {/* ── Today's Schedule ─────────────────────────────── */}
      <div id="todays-schedule" className="card-data overflow-hidden scroll-mt-20 lg:scroll-mt-4">
        <div
          className="flex justify-between items-center px-5 py-4"
          style={{ borderBottom: '1px solid var(--color-sage-border)' }}
        >
          <h2
            className="font-semibold text-base"
            style={{ fontFamily: 'var(--font-display)', color: 'var(--color-charcoal)' }}
          >
            Today&apos;s Schedule
          </h2>
          <Link
            href="/doctor/calendar"
            className="text-sm flex items-center gap-1 font-medium"
            style={{ color: 'var(--color-link)' }}
          >
            Full Calendar <ChevronRight size={14} aria-hidden="true" />
          </Link>
        </div>

        {todayAppts.length === 0 ? (
          <div className="p-10 text-center">
            <Calendar size={28} aria-hidden="true" className="mx-auto mb-2" style={{ color: 'var(--color-sage-light)' }} />
            <p className="text-sm" style={{ color: 'var(--color-sage)' }}>No appointments scheduled today</p>
          </div>
        ) : (
          <ol>
            {todayAppts.map(appt => (
              // The whole row opens the visit (the name link stretches over it); Call and WhatsApp sit above that link.
              <li key={appt.id} className="timeline-row" data-stage={appt.stage} data-current={appt === next || undefined}>
                <div className="timeline-time font-tabular">
                  <p className="text-sm font-semibold" style={{ color: 'var(--color-charcoal-mid)' }}>{formatTimeInTz(appt.startTime, tenant.timezone)}</p>
                  <p className="text-xs" style={{ color: 'var(--color-sage)' }}>{durationLabel(appt.startTime, appt.endTime)}</p>
                </div>
                <div className="timeline-rail" aria-hidden="true"><span className="timeline-dot" /></div>
                <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-4 gap-y-2">
                  <p className="min-w-0 font-medium text-sm flex items-center gap-1.5 flex-wrap" style={{ color: 'var(--color-charcoal)' }}>
                    {/* Together, so a long name wraps beside the symbol and not below it */}
                    <span className="flex min-w-0 items-center gap-1.5">
                      <VisitTypeIcon visit={appt} size={16} />
                      <Link href={visitHref(appt.id)} className="after:absolute after:inset-0"><LangText>{appt.patient?.name ?? 'Unknown'}</LangText></Link>
                    </span>
                    {ageSexOf(appt.patient) && <span className="font-normal" style={{ color: 'var(--color-sage)' }}>{ageSexOf(appt.patient)}</span>}
                    <PlanBadge plan={appt.patient?.plan} />
                    {appt.patient?.whatsappUndeliverable && <WhatsAppWarningBadge variant="compact" />}
                    {/* The symbol already says it to screen readers, and alone on a phone. */}
                    <span aria-hidden="true" className="hidden text-xs font-normal sm:inline" style={{ color: 'var(--color-sage)' }}>{visitTypeLabel(appt)}</span>
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {appt.prescription && <span className="badge badge-green">Rx</span>}
                    {appt.payment && <span className="badge badge-green">Paid</span>}
                    <span className={`badge ${STAGE[appt.stage as VisitStage].badge}`}>{STAGE[appt.stage as VisitStage].label}</span>
                    <ContactButtons phone={appt.patient?.phone} name={appt.patient?.name} className="relative z-10 sm:ml-2" />
                  </div>
                </div>
              </li>
            ))}
          </ol>
        )}
      </div>

      {/* ── Blocked Today ─────────────────────────────────── */}
      {blockedToday.length > 0 && (
        <div className="card-data overflow-hidden">
          <div
            className="flex justify-between items-center px-5 py-4"
            style={{ borderBottom: '1px solid var(--color-sage-border)' }}
          >
            <h2
              className="font-semibold text-base flex items-center gap-2"
              style={{ fontFamily: 'var(--font-display)', color: 'var(--color-charcoal)' }}
            >
              <CalendarOff size={16} style={{ color: '#B54A3C' }} />
              Blocked Today
            </h2>
            <Link
              href="/doctor/blocked-slots"
              className="text-sm flex items-center gap-1 font-medium"
              style={{ color: 'var(--color-link)' }}
            >
              Manage <ChevronRight size={14} />
            </Link>
          </div>
          <div>
            {blockedToday.map((block: any, idx: number) => (
              <div
                key={block.id}
                className="flex items-center justify-between px-5 py-3.5"
                style={{
                  borderBottom: idx < blockedToday.length - 1 ? '1px solid var(--color-sage-border)' : 'none',
                }}
              >
                <div>
                  <p className="text-sm" style={{ color: 'var(--color-charcoal)' }}>
                    {block.reason || 'Blocked period'}
                  </p>
                  {isMultiDayBlock(block) && (
                    <p className="text-xs mt-0.5" style={{ color: 'var(--color-sage)' }}>
                      Multi-day: {formatDateOnly(block.startTime)} – {formatDateOnly(block.endTime)}
                    </p>
                  )}
                </div>
                <p className="text-sm font-medium font-tabular shrink-0 ml-3" style={{ color: '#B54A3C' }}>
                  {formatBlockRangeForDay(block, today)}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── Upcoming appointments ────────────────────────── */}
      {upcomingAppts.length > 0 && (
        <div id="upcoming" className="card-data overflow-hidden scroll-mt-20 lg:scroll-mt-4">
          <div
            className="px-5 py-4"
            style={{ borderBottom: '1px solid var(--color-sage-border)' }}
          >
            <h2
              className="font-semibold text-base"
              style={{ fontFamily: 'var(--font-display)', color: 'var(--color-charcoal)' }}
            >
              Upcoming — Next 7 Days
            </h2>
          </div>
          <div>
            {upcomingAppts.map((appt: any, idx: number) => (
              <Link
                key={appt.id}
                href={`/doctor/appointments/${appt.id}`}
                className="flex items-center justify-between px-5 py-3.5 transition-colors hover:bg-[var(--color-primary-bg)]"
                style={{
                  borderBottom: idx < upcomingAppts.length - 1 ? '1px solid var(--color-sage-border)' : 'none',
                }}
              >
                <div>
                  <p className="font-medium text-sm flex items-center gap-1.5" style={{ color: 'var(--color-charcoal)' }}>
                    <VisitTypeIcon visit={appt} size={16} decorative />
                    <span>{appt.patient?.name ?? 'Unknown'}</span>
                    <PlanBadge plan={appt.patient?.plan} />
                      {appt.patient?.whatsappUndeliverable && <WhatsAppWarningBadge variant="compact" />}
                  </p>
                  <p className="text-xs font-tabular" style={{ color: 'var(--color-sage)' }}>
                    {formatDate(appt.startTime)}{durationLabel(appt.startTime, appt.endTime) && ` · ${durationLabel(appt.startTime, appt.endTime)}`} · {visitTypeLabel(appt)}
                  </p>
                </div>
                <ChevronRight size={15} style={{ color: 'var(--color-sage-light)' }} />
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

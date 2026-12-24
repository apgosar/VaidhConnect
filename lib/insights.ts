import { countComplaints } from './complaints'
import { PAYMENT_MODES } from './constants'
import { GENDER_LABEL, isGender } from './gender'
import { planOf, type PatientPlan } from './patientPlans'
import { isRemoteVisit } from './rxSettings'
import { addDaysYmd, ageFromDob, dayNameOfYmd, describeYmd, hourInTz, isValidYmd, ymdInTz } from './time'

/** The figures behind the Insights page. Nothing here reads the database: lib/modules/insights.ts does that. */

// ── The period ──────────────────────────────────────────────────────────

export const PERIOD_KINDS = ['this-month', 'last-month', 'ytd', 'month', 'custom'] as const
export type PeriodKind = typeof PERIOD_KINDS[number]
export const MAX_PERIOD_DAYS = 366

/** All dates are calendar days (YYYY-MM-DD) in the clinic's timezone, first and last included. */
export interface Period {
  kind: PeriodKind
  from: string
  to: string
  days: number
  label: string
  /** The equally long stretch just before, for comparison. */
  previous: { from: string; to: string }
}

type Query = Record<string, string | string[] | undefined>
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? ''

const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1
const lastDayOfMonth = (ym: string) => {
  const [y, m] = ym.split('-').map(Number)
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10)
}
const utcFormat = (ymd: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', ...o }).format(new Date(`${ymd}T00:00:00Z`))
const monthLabel = (ym: string) => utcFormat(`${ym}-01`, { month: 'long', year: 'numeric' })

/** "Wed, 28 Oct 2026" */
export const dayLabel = (ymd: string) => {
  const d = describeYmd(ymd)
  return `${d.weekdayShort}, ${d.day} ${d.monthShort} ${ymd.slice(0, 4)}`
}
const shortDate = (ymd: string) => { const d = describeYmd(ymd); return `${d.day} ${d.monthShort} ${ymd.slice(0, 4)}` }

/** Reads the period from the page address. Returns a sentence when it cannot be used. A period still running ends today. */
export function resolvePeriod(query: Query, today: string): Period | string {
  const asked = one(query.period) || 'this-month'
  if (!(PERIOD_KINDS as readonly string[]).includes(asked)) return 'Choose a period from the list.'
  const kind = asked as PeriodKind
  const thisMonth = today.slice(0, 7)

  let from: string, to: string, label: string
  if (kind === 'ytd') {
    from = `${today.slice(0, 4)}-01-01`; to = today; label = `${today.slice(0, 4)} so far`
  } else if (kind === 'custom') {
    from = one(query.from); to = one(query.to)
    if (!isValidYmd(from) || !isValidYmd(to)) return 'Choose both a first and a last day.'
    if (from > to) return 'The last day must be on or after the first day.'
    if (from > today) return 'That period has not started yet.'
    if (daysBetween(from, to) > MAX_PERIOD_DAYS) return 'Choose a period of up to one year.'
    if (to > today) to = today
    label = from === to ? shortDate(from) : `${shortDate(from)} to ${shortDate(to)}`
  } else {
    const ym = kind === 'this-month' ? thisMonth : kind === 'last-month' ? addDaysYmd(`${thisMonth}-01`, -1).slice(0, 7) : one(query.month)
    if (!isValidYmd(`${ym}-01`)) return 'Choose a month.'
    if (ym > thisMonth) return 'That month has not started yet.'
    from = `${ym}-01`; to = lastDayOfMonth(ym); label = monthLabel(ym)
    if (to > today) { to = today; label += ' so far' }
  }
  const days = daysBetween(from, to)
  return { kind, from, to, days, label, previous: { from: addDaysYmd(from, -days), to: addDaysYmd(from, -1) } }
}

// ── What counts ─────────────────────────────────────────────────────────

export interface InsightAppointment {
  patientId?: string | null
  startTime: Date
  status: string
  visitType?: string | null
  consultationType?: string | null
  chiefComplaint?: string | null
  rescheduleCount?: number
}
export interface InsightPatient { id: string; name: string; dob?: Date | null; gender?: string | null; planId?: string | null }
export interface InsightPayment { amount: number; mode: string; paidAt: Date }

/** A visit took place if it was marked done, or was booked and its time has passed. */
export const isVisit = (a: Pick<InsightAppointment, 'status' | 'startTime'>, now: Date): boolean =>
  a.status === 'COMPLETED' || (a.status === 'BOOKED' && a.startTime <= now)

export type VisitKind = 'clinic' | 'home' | 'tele' | 'other' | 'unrecorded'

/** How the patient was seen. Only what was recorded: a visit with nothing chosen is never guessed to be at the clinic. */
export function visitKind(a: Pick<InsightAppointment, 'visitType' | 'consultationType'>): VisitKind {
  const chosen = a.consultationType?.trim()
  if (isRemoteVisit({ consultationType: chosen, visitType: a.visitType })) return 'tele'
  if (!chosen) return 'unrecorded'
  if (/\bhome\b/i.test(chosen)) return 'home'
  if (/clinic/i.test(chosen)) return 'clinic'
  return 'other'
}

// ── The figures ─────────────────────────────────────────────────────────

export interface Bar { label: string; value: number }
export interface Change { now: number; before: number }
export interface PlanShare { plan: PatientPlan | null; label: string; patients: number; visits: number }
export interface TopPatient { id: string; name: string; visits: number; plan: PatientPlan | null }

export interface Insights {
  visits: Change
  patients: Change
  /** Every day that shares the highest number of visits, earliest first. */
  busiestDays: { days: string[]; visits: number } | null
  /** Most visits first. `topTied` is how many share first place. */
  topPatients: TopPatient[]
  topTied: number
  kinds: { kind: VisitKind; label: string; value: number }[]
  plans: PlanShare[]
  weekdays: Bar[]
  hours: Bar[]
  trend: { by: 'day' | 'month'; bars: Bar[] }
  newPatients: number
  returningPatients: number
  ages: Bar[]
  genders: Bar[]
  complaints: Bar[]
  cancelled: number
  noShow: number
  rescheduled: number
  /** Null when the clinic does not use payments. */
  collections: { total: Change; count: number; modes: Bar[] } | null
}

const KIND_LABEL: Record<VisitKind, string> = { clinic: 'At clinic', home: 'Home visit', tele: 'Teleconsultation', other: 'Other', unrecorded: 'Not recorded' }
const WEEK = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'] as const
const AGE_GROUPS: [string, number][] = [['0 to 12', 12], ['13 to 17', 17], ['18 to 39', 39], ['40 to 59', 59], ['60 and over', Infinity]]
const MODE_LABEL: Record<typeof PAYMENT_MODES[number], string> = { CASH: 'Cash', UPI: 'UPI', CARD: 'Card', OTHER: 'Other' }
const TOP = 5

const hourLabel = (h: number) => `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`

function countBy<T>(items: T[], key: (item: T) => string): Map<string, number> {
  const counts = new Map<string, number>()
  for (const item of items) counts.set(key(item), (counts.get(key(item)) ?? 0) + 1)
  return counts
}

export function computeInsights({ appointments, patients, payments, plans, period, timezone, now }: {
  /** Every appointment up to the end of the period, earlier ones included: they tell new patients from returning ones. */
  appointments: InsightAppointment[]
  patients: InsightPatient[]
  /** Null when the clinic does not use payments. */
  payments: InsightPayment[] | null
  plans: PatientPlan[]
  period: Period
  timezone: string
  now: Date
}): Insights {
  const within = (day: string, r: { from: string; to: string }) => day >= r.from && day <= r.to
  const dated = appointments.map(a => ({ ...a, day: ymdInTz(a.startTime, timezone) }))
  const inPeriod = dated.filter(a => within(a.day, period))
  const allVisits = dated.filter(a => isVisit(a, now))
  const visits = allVisits.filter(a => within(a.day, period))
  const visitsBefore = allVisits.filter(a => within(a.day, period.previous))
  const idsOf = (list: InsightAppointment[]) => new Set(list.flatMap(a => a.patientId || []))
  const seen = idsOf(visits)
  const seenEarlier = idsOf(allVisits.filter(a => a.day < period.from))
  const patientOf = new Map(patients.map(p => [p.id, p]))

  // Busiest day
  const perDay = countBy(visits, a => a.day)
  const most = Math.max(0, ...perDay.values())

  // Patients, most visits first
  const perPatient = countBy(visits.filter(a => a.patientId), a => a.patientId!)
  const ranked: TopPatient[] = [...perPatient].flatMap(([id, count]) => {
    const p = patientOf.get(id)
    return p ? [{ id, name: p.name, visits: count, plan: planOf(plans, p.planId) ?? null }] : [] // a deleted patient has no name to show
  }).sort((a, b) => b.visits - a.visits || a.name.localeCompare(b.name))

  // Plan patients against everyone else
  const shares = new Map<string, PlanShare>()
  for (const plan of plans) shares.set(plan.id, { plan, label: plan.name, patients: 0, visits: 0 })
  const none: PlanShare = { plan: null, label: 'No plan', patients: 0, visits: 0 }
  const unknown: PlanShare = { plan: null, label: 'Patient record deleted', patients: 0, visits: 0 }
  const shareOf = (id?: string | null) => {
    const p = id ? patientOf.get(id) : undefined
    return p ? shares.get(p.planId ?? '') ?? none : unknown
  }
  for (const a of visits) shareOf(a.patientId).visits++
  for (const id of seen) shareOf(id).patients++

  // Who they are
  const known = [...seen].map(id => patientOf.get(id))
  const ageGroup = (p?: InsightPatient) => {
    if (!p?.dob || Number.isNaN(p.dob.getTime())) return 'Not recorded'
    const age = ageFromDob(p.dob.toISOString().slice(0, 10), period.to)
    return AGE_GROUPS.find(([, max]) => age <= max)![0]
  }
  const ages = countBy(known, ageGroup)
  const genders = countBy(known, p => (isGender(p?.gender) ? GENDER_LABEL[p.gender] : 'Not recorded'))
  const bars = (labels: string[], counts: Map<string, number>, optional: string[] = []): Bar[] =>
    [...labels, ...optional.filter(l => counts.get(l))].map(label => ({ label, value: counts.get(label) ?? 0 }))

  // When they come
  const perHour = countBy(visits, a => String(hourInTz(a.startTime, timezone)))
  const hoursUsed = [...perHour.keys()].map(Number)
  const hours: Bar[] = []
  if (hoursUsed.length) {
    for (let h = Math.min(...hoursUsed); h <= Math.max(...hoursUsed); h++) hours.push({ label: hourLabel(h), value: perHour.get(String(h)) ?? 0 })
  }
  const perWeekday = countBy(visits, a => dayNameOfYmd(a.day))

  const daily = period.days <= 31
  const trend: Bar[] = []
  if (daily) {
    for (let d = period.from; d <= period.to; d = addDaysYmd(d, 1)) trend.push({ label: `${describeYmd(d).day} ${describeYmd(d).monthShort}`, value: perDay.get(d) ?? 0 })
  } else {
    const perMonth = countBy(visits, a => a.day.slice(0, 7))
    for (let m = period.from.slice(0, 7); m <= period.to.slice(0, 7); m = addDaysYmd(lastDayOfMonth(m), 1).slice(0, 7)) {
      trend.push({ label: utcFormat(`${m}-01`, { month: 'short', year: '2-digit' }), value: perMonth.get(m) ?? 0 })
    }
  }

  const kinds = countBy(visits, visitKind)
  const newPatients = [...seen].filter(id => !seenEarlier.has(id)).length

  let collections: Insights['collections'] = null
  if (payments) {
    const sum = (list: InsightPayment[]) => list.reduce((t, p) => t + p.amount, 0)
    const paidIn = (r: { from: string; to: string }) => payments.filter(p => within(ymdInTz(p.paidAt, timezone), r))
    const paid = paidIn(period)
    collections = {
      total: { now: sum(paid), before: sum(paidIn(period.previous)) },
      count: paid.length,
      modes: PAYMENT_MODES.map(m => ({
        label: MODE_LABEL[m],
        value: sum(paid.filter(p => p.mode === m || (m === 'OTHER' && !(PAYMENT_MODES as readonly string[]).includes(p.mode)))),
      })),
    }
  }

  return {
    visits: { now: visits.length, before: visitsBefore.length },
    patients: { now: seen.size, before: idsOf(visitsBefore).size },
    busiestDays: most ? { days: [...perDay].filter(([, n]) => n === most).map(([d]) => d).sort(), visits: most } : null,
    topPatients: ranked.slice(0, TOP),
    topTied: ranked.filter(p => p.visits === ranked[0].visits).length,
    kinds: (Object.keys(KIND_LABEL) as VisitKind[])
      .map(kind => ({ kind, label: KIND_LABEL[kind], value: kinds.get(kind) ?? 0 }))
      .filter(k => k.value > 0 || (k.kind !== 'other' && k.kind !== 'unrecorded')),
    plans: [...shares.values(), none, ...(unknown.visits ? [unknown] : [])],
    weekdays: WEEK.map(d => ({ label: d[0].toUpperCase() + d.slice(1, 3), value: perWeekday.get(d) ?? 0 })),
    hours,
    trend: { by: daily ? 'day' : 'month', bars: trend },
    newPatients,
    returningPatients: seen.size - newPatients,
    ages: bars(AGE_GROUPS.map(([l]) => l), ages, ['Not recorded']),
    genders: bars([GENDER_LABEL.FEMALE, GENDER_LABEL.MALE], genders, [GENDER_LABEL.OTHER, 'Not recorded']),
    complaints: countComplaints(visits.map(a => a.chiefComplaint)).slice(0, TOP).map(c => ({ label: c.text, value: c.uses })),
    cancelled: inPeriod.filter(a => a.status === 'CANCELLED').length,
    noShow: inPeriod.filter(a => a.status === 'NO_SHOW').length,
    rescheduled: inPeriod.filter(a => (a.rescheduleCount ?? 0) > 0).length,
    collections,
  }
}

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { FakeFirestore, fakeTenantDb } from './helpers/fakeFirestore'

const h = vi.hoisted(() => ({ db: null as unknown }))
vi.mock('@/lib/db/tenant', () => ({ tenantDb: () => h.db }))

import { computeInsights, isVisit, resolvePeriod, visitKind, type InsightAppointment, type InsightPatient, type InsightPayment, type Period } from '@/lib/insights'
import { loadInsights } from '@/lib/modules/insights'
import type { PatientPlan } from '@/lib/patientPlans'

const TZ = 'Asia/Kolkata'
const TODAY = '2026-12-23'
const NOW = new Date('2026-12-23T06:30:00Z') // 12:00 IST
const HHP: PatientPlan = { id: 'hhp', name: 'Happy Health Plan', code: 'HHP', color: 'violet' }
const period = (q: Record<string, string>, today = TODAY) => resolvePeriod(q, today) as Period
const NOVEMBER = period({ period: 'month', month: '2026-11' })

const ist = (day: string, time = '10:00') => new Date(`${day}T${time}:00+05:30`)
const visit = (patientId: string, day: string, extra: Partial<InsightAppointment> = {}, time?: string): InsightAppointment =>
  ({ patientId, startTime: ist(day, time), status: 'COMPLETED', ...extra })
const person = (id: string, extra: Partial<InsightPatient> = {}): InsightPatient => ({ id, name: `Patient ${id}`, ...extra })
const run = (appointments: InsightAppointment[], o: { patients?: InsightPatient[]; payments?: InsightPayment[] | null; plans?: PatientPlan[]; period?: Period } = {}) =>
  computeInsights({ appointments, patients: o.patients ?? ['a', 'b', 'c', 'd', 'e'].map(id => person(id)), payments: o.payments ?? null, plans: o.plans ?? [], period: o.period ?? NOVEMBER, timezone: TZ, now: NOW })
const value = (bars: { label: string; value: number }[], label: string) => bars.find(b => b.label === label)?.value

describe('resolvePeriod', () => {
  it('shows this month up to today unless told otherwise', () => {
    expect(period({})).toMatchObject({ kind: 'this-month', from: '2026-12-01', to: TODAY, days: 23, label: 'December 2026 so far', previous: { from: '2026-11-08', to: '2026-11-30' } })
  })

  it('knows last month across a new year', () => {
    expect(period({ period: 'last-month' }, '2027-01-15')).toMatchObject({ from: '2026-12-01', to: '2026-12-31', label: 'December 2026' })
    expect(period({ period: 'last-month' }, '2026-03-31')).toMatchObject({ from: '2026-02-01', to: '2026-02-28' })
  })

  it('covers the year to date, and a leap February', () => {
    expect(period({ period: 'ytd' })).toMatchObject({ from: '2026-01-01', to: TODAY, label: '2026 so far' })
    expect(period({ period: 'month', month: '2024-02' })).toMatchObject({ to: '2024-02-29', days: 29 })
  })

  it('ends a custom range at today and accepts a full leap year', () => {
    expect(period({ period: 'custom', from: '2026-12-20', to: '2027-01-05' })).toMatchObject({ to: TODAY, days: 4, previous: { from: '2026-12-16', to: '2026-12-19' } })
    expect(period({ period: 'custom', from: '2024-01-01', to: '2024-12-31' }).days).toBe(366)
  })

  it.each([
    [{ period: 'decade' }, /from the list/],
    [{ period: 'month' }, /Choose a month/],
    [{ period: 'month', month: '2026-13' }, /Choose a month/],
    [{ period: 'month', month: '2027-01' }, /not started/],
    [{ period: 'custom', from: '2026-11-01' }, /both/],
    [{ period: 'custom', from: '2026-02-30', to: '2026-03-01' }, /both/],
    [{ period: 'custom', from: '2026-11-05', to: '2026-11-01' }, /on or after/],
    [{ period: 'custom', from: '2027-01-01', to: '2027-01-02' }, /not started/],
    [{ period: 'custom', from: '2024-01-01', to: '2025-01-01' }, /one year/],
  ])('explains what is wrong with %o', (query, message) => {
    expect(resolvePeriod(query as Record<string, string>, TODAY)).toMatch(message)
  })
})

describe('what counts', () => {
  it('counts done visits and booked ones whose time has passed', () => {
    const at = (status: string, startTime: Date) => isVisit({ status, startTime }, NOW)
    const past = new Date(NOW.getTime() - 1000), future = new Date(NOW.getTime() + 1000)
    expect([at('BOOKED', past), at('COMPLETED', past), at('COMPLETED', future)]).toEqual([true, true, true])
    expect([at('BOOKED', future), at('CANCELLED', past), at('NO_SHOW', past)]).toEqual([false, false, false])
  })

  it.each([
    [{ consultationType: 'At clinic' }, 'clinic'],
    [{ consultationType: 'Home visit' }, 'home'],
    [{ consultationType: 'Teleconsultation' }, 'tele'],
    [{ visitType: 'TELECONSULTATION' }, 'tele'],
    [{ visitType: 'TELECONSULTATION', consultationType: 'Home visit' }, 'home'],
    [{ consultationType: 'Camp' }, 'other'],
    [{}, 'unrecorded'],
    [{ consultationType: '  ' }, 'unrecorded'],
  ])('sorts %o as %s', (a, kind) => expect(visitKind(a)).toBe(kind))
})

describe('computeInsights', () => {
  it('finds the busiest day and names every tied day and patient', () => {
    const s = run([visit('a', '2026-11-03'), visit('b', '2026-11-03'), visit('a', '2026-11-10'), visit('b', '2026-11-10'), visit('c', '2026-11-11')])
    expect(s.busiestDays).toEqual({ days: ['2026-11-03', '2026-11-10'], visits: 2 })
    expect(s.topPatients.map(p => [p.id, p.visits])).toEqual([['a', 2], ['b', 2], ['c', 1]])
    expect(s.topTied).toBe(2)
  })

  it('puts visits near midnight on the clinic’s own day', () => {
    const s = run([visit('a', '2026-11-01', {}, '00:15'), visit('b', '2026-11-30', {}, '23:45'), visit('c', '2026-12-01', {}, '00:15'), visit('d', '2026-10-31', {}, '23:45')])
    expect(s.visits).toEqual({ now: 2, before: 1 })
    expect(value(s.trend.bars, '1 Nov')).toBe(1)
    expect(value(s.trend.bars, '30 Nov')).toBe(1)
    expect(s.hours).toHaveLength(24)
    expect(value(s.hours, '12 AM')).toBe(1)
  })

  it('splits patients and visits by plan, counting a removed plan as none', () => {
    const s = run([visit('a', '2026-11-03'), visit('a', '2026-11-04'), visit('b', '2026-11-03'), visit('c', '2026-11-03'), visit('gone', '2026-11-03')],
      { plans: [HHP], patients: [person('a', { planId: 'hhp' }), person('b'), person('c', { planId: 'removed' })] })
    expect(s.plans.map(p => [p.label, p.patients, p.visits])).toEqual([['Happy Health Plan', 1, 2], ['No plan', 2, 2], ['Patient record deleted', 1, 1]])
    expect(s.topPatients.map(p => p.id)).not.toContain('gone')
    expect(s.visits.now).toBe(5)
  })

  it('tells new patients from returning ones by their real earlier visits', () => {
    const s = run([visit('a', '2025-01-05'), visit('a', '2026-11-03'), visit('b', '2026-10-01', { status: 'CANCELLED' }), visit('b', '2026-11-03'), visit('b', '2026-11-04')])
    expect([s.newPatients, s.returningPatients]).toEqual([1, 1])
  })

  it('groups ages and gender, showing what is missing', () => {
    const s = run([visit('a', '2026-11-03'), visit('b', '2026-11-03'), visit('c', '2026-11-03')], {
      patients: [person('a', { dob: new Date('2013-12-01T00:00:00Z'), gender: 'FEMALE' }), person('b', { dob: new Date('1966-11-30T00:00:00Z'), gender: 'MALE' }), person('c')],
    })
    expect(s.ages.filter(b => b.value)).toEqual([{ label: '0 to 12', value: 1 }, { label: '60 and over', value: 1 }, { label: 'Not recorded', value: 1 }])
    expect(s.genders).toEqual([{ label: 'Female', value: 1 }, { label: 'Male', value: 1 }, { label: 'Not recorded', value: 1 }])
  })

  it('counts cancelled, missed and moved appointments apart from visits', () => {
    const s = run([visit('a', '2026-11-03', { rescheduleCount: 2 }), visit('b', '2026-11-03', { status: 'NO_SHOW' }), visit('c', '2026-11-03', { status: 'CANCELLED' }), visit('d', '2026-10-03', { status: 'CANCELLED' })])
    expect([s.visits.now, s.noShow, s.cancelled, s.rescheduled]).toEqual([1, 1, 1, 1])
  })

  it('adds up collections by the day paid', () => {
    const pay = (amount: number, mode: string, day: string): InsightPayment => ({ amount, mode, paidAt: ist(day) })
    const s = run([], { payments: [pay(500, 'CASH', '2026-11-02'), pay(300, 'UPI', '2026-11-02'), pay(100, 'CHEQUE', '2026-11-30'), pay(400, 'CASH', '2026-10-30'), pay(9, 'CASH', '2026-12-01')] })
    expect(s.collections).toMatchObject({ total: { now: 900, before: 400 }, count: 3 })
    expect(s.collections!.modes.map(m => m.value)).toEqual([500, 300, 0, 100])
  })

  it('shows months for a long period, across a new year', () => {
    const s = run([visit('a', '2025-12-31'), visit('a', '2026-02-01')], { period: period({ period: 'custom', from: '2025-12-15', to: '2026-02-10' }) })
    expect(s.trend).toEqual({ by: 'month', bars: [{ label: 'Dec 25', value: 1 }, { label: 'Jan 26', value: 0 }, { label: 'Feb 26', value: 1 }] })
  })

  it('copes with a period in which nothing happened', () => {
    const s = run([])
    expect(s).toMatchObject({ visits: { now: 0, before: 0 }, busiestDays: null, topPatients: [], topTied: 0, hours: [], complaints: [], collections: null })
  })
})

describe('loadInsights', () => {
  const tenant = { clinicId: 'c1', storage: 'scoped' as const, timezone: TZ }
  beforeEach(async () => {
    const db = fakeTenantDb(new FakeFirestore())
    h.db = db
    await db.profile().set({ patientPlans: [HHP] })
    await db.col('patients').doc('a').set({ name: 'Asha', planId: 'hhp', dob: new Date('1980-01-01T00:00:00Z'), gender: 'FEMALE' })
    const add = (patientId: string, startTime: Date, extra = {}) => db.col('appointments').add({ doctorId: 'c1', patientId, startTime, status: 'COMPLETED', ...extra })
    await add('a', ist('2025-06-01'))
    await add('a', ist('2026-11-03'), { consultationType: 'Home visit', chiefComplaint: 'Fever, cough' })
    await add('deleted', ist('2026-11-30', '23:45'))
    await add('a', ist('2026-12-01', '00:00')) // the next month
    await db.col('payments').add({ amount: 500, mode: 'UPI', paidAt: ist('2026-11-03') })
  })

  it('joins patients, plans and payments', async () => {
    const s = await loadInsights(tenant, NOVEMBER, NOW)
    expect(s.visits.now).toBe(2)
    expect(s.topPatients).toEqual([{ id: 'a', name: 'Asha', visits: 1, plan: HHP }])
    expect([s.newPatients, s.returningPatients]).toEqual([1, 1])
    expect(s.kinds.find(k => k.kind === 'home')?.value).toBe(1)
    expect(s.complaints.map(c => c.label)).toEqual(['cough', 'Fever'])
    expect(s.collections?.total.now).toBe(500)
  })

  it('leaves money out when the clinic does not use payments', async () => {
    expect((await loadInsights({ ...tenant, features: { payments: false } }, NOVEMBER, NOW)).collections).toBeNull()
  })
})

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { NextRequest } from 'next/server'
import { FakeFirestore, fakeTenantDb } from './helpers/fakeFirestore'

const h = vi.hoisted(() => ({ db: null as any, session: null as any }))
const tenant = { clinicId: 'c1', storage: 'scoped' as const, timezone: 'Asia/Kolkata' }
vi.mock('@/lib/db/tenant', () => ({ tenantDb: () => h.db }))
vi.mock('@/lib/tenant/resolve', () => ({ getTenant: async () => ({ clinicId: 'c1', storage: 'scoped', timezone: 'Asia/Kolkata' }) }))
vi.mock('@/lib/auth/session', () => ({ getSession: async () => h.session }))
vi.mock('@/lib/audit', () => ({ audit: vi.fn(async () => {}) }))
vi.mock('@/lib/storage', () => ({ deleteFile: vi.fn(), uploadFile: vi.fn(), tenantPath: vi.fn() }))
vi.mock('@/lib/email', () => ({ sendEmail: vi.fn(async () => true) }))
vi.mock('@/lib/whatsapp', () => ({
  sendBookingConfirmation: vi.fn(async () => true), sendCancellation: vi.fn(async () => true), sendRescheduled: vi.fn(async () => true),
  sendSummaryUpdate: vi.fn(async () => true), sendDailySummary: vi.fn(async () => true), sendPinResetCode: vi.fn(async () => true),
}))

import { cleanPatientPlans, patientPlansOf, planOf, PLAN_COLORS, type PatientPlan } from '@/lib/patientPlans'
import { nameWithAgeSex } from '@/lib/modules/patientLabel'
import { bookAppointment, cancelAppointment } from '@/lib/modules/booking'
import { processDailySummary } from '@/lib/modules/dailySummary'
import { PUT, POST } from '@/app/api/patients/route'
import { GET as searchRoute } from '@/app/api/patients/search/route'
import { PATCH as patchProfile } from '@/app/api/doctor/profile/route'
import { GET as calendarRoute } from '@/app/api/doctor/appointments/route'
import { bookingSchema } from '@/lib/validation'
import * as wa from '@/lib/whatsapp'

const HHP: PatientPlan = { id: 'plan-hhp', name: 'Happy Health Plan', code: 'HHP', color: 'violet' }
const GOLD: PatientPlan = { id: 'plan-gold', name: 'Gold Plan', code: 'GOLD', color: 'orange' }
const closed = { open: false, morning: null, evening: null }
const NOW = new Date('2026-11-02T04:45:00Z') // Monday 10:15 IST, just after the summary hour
const slot = (hh: number, m = 0) => {
  const start = new Date(Date.UTC(2026, 10, 2, hh, m) - 5.5 * 3600_000)
  return { startTime: start.toISOString(), endTime: new Date(start.getTime() + 30 * 60_000).toISOString() }
}
const staff = { kind: 'staff' as const, uid: 'u1' }
const details = { name: 'Asha Rao', phone: '+919800000001', dob: '1970-01-01', gender: 'FEMALE' as const }
const json = (method: string, body: unknown) => new Request('http://x/api', { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })

let fs: FakeFirestore
const patients = () => [...fs.coll('clinics/c1/patients').values()]
const err = async (p: Promise<unknown>) => { try { await p; return null } catch (e: any) { return e } }

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(NOW)
  fs = new FakeFirestore(); h.db = fakeTenantDb(fs); h.session = { uid: 'u1', role: 'DOCTOR' }
  fs.coll('clinics').set('c1', {
    clinicName: 'Test Clinic', name: 'Dr Test', slotDurationMins: 30, summaryHour: 10, whatsappPhone: '+919700000000', patientPlans: [HHP, GOLD],
    timings: { monday: { open: true, morning: { start: '09:00', end: '13:00' }, evening: null }, tuesday: closed, wednesday: closed, thursday: closed, friday: closed, saturday: closed, sunday: closed },
  })
  vi.clearAllMocks()
})
afterEach(() => vi.useRealTimers())

describe('the clinic\'s list of plans', () => {
  it('is tidied, and rows left blank are dropped', () => {
    expect(cleanPatientPlans([{ ...HHP, name: '  Happy   Health Plan ', code: ' HHP ' }, { id: 'x', name: ' ', code: '', color: 'blue' }])).toEqual([HHP])
  })
  it('says what is wrong in words', () => {
    expect(cleanPatientPlans([{ ...HHP, code: '' }])).toMatch(/both a name and a short code/)
    expect(cleanPatientPlans([HHP, { ...GOLD, code: 'hhp' }])).toMatch(/short code hhp/)
    expect(cleanPatientPlans([{ ...HHP, code: 'WAYTOOLONGCODE' }])).toMatch(/at most/)
    expect(cleanPatientPlans([{ ...HHP, color: 'constructor' }])).toMatch(/not valid/)
    expect(cleanPatientPlans(Array.from({ length: 11 }, (_, i) => ({ ...HHP, id: `p${i}`, code: `C${i}` })))).toMatch(/at most 10/)
  })
  it('is saved from Settings, by those who may change settings', async () => {
    const renamed = { ...HHP, name: 'Healthy Homes Plan' }
    expect((await patchProfile(json('PATCH', { patientPlans: [renamed] }))).status).toBe(200)
    expect(patientPlansOf(fs.coll('clinics').get('c1')!)).toEqual([renamed])
    expect((await patchProfile(json('PATCH', { patientPlans: [{ ...HHP, name: '' }] }))).status).toBe(400)
    h.session = { uid: 'u2', role: 'STAFF' }
    expect((await patchProfile(json('PATCH', { patientPlans: [] }))).status).toBe(403)
  })
  it('makes patients of a removed plan show as normal ones', () => {
    expect(planOf([GOLD], HHP.id)).toBeUndefined()
    expect(nameWithAgeSex({ name: 'Asha', planId: HHP.id }, '2026-11-02', [GOLD])).toBe('Asha')
  })
  it('only offers colours that can be read (4.5:1): white on the badge, dark text on the card', () => {
    const lum = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((s, c, i) => s + c * [0.2126, 0.7152, 0.0722][i], 0)
    const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }
    for (const { solid, tint } of Object.values(PLAN_COLORS)) {
      expect(ratio('#ffffff', solid)).toBeGreaterThan(4.5)
      expect(ratio('#2B2B26', tint)).toBeGreaterThan(4.5)
    }
  })
})

describe('marking a patient while booking', () => {
  it('remembers the plan on a new patient', async () => {
    await bookAppointment(tenant, { patient: details, planId: HHP.id, ...slot(11) }, staff)
    expect(patients()[0].planId).toBe(HHP.id)
  })
  it('sets, keeps and clears it for a patient already on the books', async () => {
    fs.collection('clinics/c1/patients').doc('p1').setNow({ ...details, dob: new Date('1970-01-01T00:00:00Z') })
    await bookAppointment(tenant, { patientId: 'p1', planId: HHP.id, ...slot(11) }, staff)
    expect(patients()[0].planId).toBe(HHP.id)
    await bookAppointment(tenant, { patientId: 'p1', ...slot(11, 30) }, staff) // nothing said about the plan
    expect(patients()[0].planId).toBe(HHP.id)
    await bookAppointment(tenant, { patientId: 'p1', planId: null, ...slot(12) }, staff)
    expect(patients()[0].planId).toBeNull()
  })
  it('refuses a plan the clinic does not have, before booking anything', async () => {
    expect(await err(bookAppointment(tenant, { patient: details, planId: 'nope', ...slot(11) }, staff))).toMatchObject({ status: 400 })
    expect(patients()).toHaveLength(0)
    expect(fs.coll('clinics/c1/appointments').size).toBe(0)
  })
  it('does not let the public put themselves on a plan', async () => {
    const e = await err(bookAppointment(tenant, { patient: details, pin: '4821', planId: HHP.id, ...slot(11) }, { kind: 'public', ip: '1.1.1.1' }))
    expect(e).toMatchObject({ status: 403 })
    expect(patients()).toHaveLength(0)
  })
  it('leaves the patient alone when the slot is already taken', async () => {
    fs.collection('clinics/c1/patients').doc('p1').setNow({ ...details, dob: new Date('1970-01-01T00:00:00Z') })
    await bookAppointment(tenant, { patient: { ...details, name: 'Ravi Shah' }, ...slot(11) }, staff)
    expect(await err(bookAppointment(tenant, { patientId: 'p1', planId: HHP.id, ...slot(11) }, staff))).toMatchObject({ status: 409 })
    expect(fs.coll('clinics/c1/patients').get('p1')!.planId).toBeUndefined()
  })
  it('is part of the booking request', () => {
    expect(bookingSchema.parse({ patientId: 'p1', planId: HHP.id, ...slot(11) }).planId).toBe(HHP.id)
    expect('planId' in bookingSchema.parse({ patientId: 'p1', ...slot(11) })).toBe(false)
  })
})

describe('marking a patient from Edit patient', () => {
  beforeEach(() => { fs.collection('clinics/c1/patients').doc('p1').setNow({ ...details, dob: new Date('1970-01-01T00:00:00Z'), planId: HHP.id }) })
  it('changes it, clears it, and leaves it alone when it is not mentioned', async () => {
    expect((await PUT(json('PUT', { id: 'p1', planId: GOLD.id }))).status).toBe(200)
    expect(patients()[0].planId).toBe(GOLD.id)
    await PUT(json('PUT', { id: 'p1', email: 'a@example.com' }))
    expect(patients()[0].planId).toBe(GOLD.id)
    await PUT(json('PUT', { id: 'p1', planId: null }))
    expect(patients()[0].planId).toBeNull()
  })
  it('refuses an unknown plan', async () => {
    expect((await PUT(json('PUT', { id: 'p1', planId: 'nope' }))).status).toBe(400)
    expect((await POST(json('POST', { ...details, name: 'New One', planId: 'nope' }))).status).toBe(400)
    expect(patients()).toHaveLength(1)
    expect(patients()[0].planId).toBe(HHP.id)
  })
})

describe('what the doctor and the patient are told', () => {
  it('shows the plan in the schedule update to the doctor, never in the message to the patient', async () => {
    await bookAppointment(tenant, { patient: details, planId: HHP.id, ...slot(11) }, staff)
    const update = vi.mocked(wa.sendSummaryUpdate).mock.calls[0][1]
    expect(update.change).toBe('New booking by Asha Rao (HHP) for 11:00 AM')
    expect(update.scheduleList).toBe('11:00 AM - Asha Rao 56F ⭐HHP - +919800000001')

    const [id] = [...fs.coll('clinics/c1/appointments').keys()]
    await cancelAppointment(tenant, id, staff)
    expect(vi.mocked(wa.sendSummaryUpdate).mock.calls[1][1].change).toContain('Asha Rao (HHP)')

    const toPatient = JSON.stringify([vi.mocked(wa.sendBookingConfirmation).mock.calls, vi.mocked(wa.sendCancellation).mock.calls])
    expect(toPatient).toContain('Asha Rao')
    expect(toPatient).not.toContain('HHP')
  })
  it('shows it in the morning summary, and leaves normal patients as they were', async () => {
    fs.collection('clinics/c1/patients').doc('p1').setNow({ ...details, dob: new Date('1970-01-01T00:00:00Z'), planId: HHP.id })
    fs.coll('clinics/c1/patients').set('p2', { name: 'Ravi', phone: '+919800000002' })
    for (const [p, hh] of [['p1', 11], ['p2', 12]] as const) {
      const s = slot(hh)
      await h.db.col('appointments').doc(p).set({ doctorId: 'c1', patientId: p, status: 'BOOKED', startTime: new Date(s.startTime), endTime: new Date(s.endTime) })
    }
    expect(await processDailySummary(tenant as any, NOW)).toBe('sent')
    expect(vi.mocked(wa.sendDailySummary).mock.calls[0][1].scheduleList).toBe('11:00 AM - Asha Rao 56F ⭐HHP - +919800000001\n12:00 PM - Ravi - +919800000002')
  })
})

describe('finding plan patients', () => {
  const search = async (qs: string) => searchRoute(new NextRequest(`http://x/api/patients/search?${qs}`))
  const names = async (qs: string) => ((await (await search(qs)).json()).patients as any[]).map(p => p.name).sort()
  beforeEach(() => {
    const c = fs.coll('clinics/c1/patients')
    c.set('p1', { name: 'Asha Rao', phone: '+919800000001', planId: HHP.id })
    c.set('p2', { name: 'Asha Shah', phone: '+919800000002' })
    c.set('p3', { name: 'Ravi Shah', phone: '+919800000003', planId: HHP.id })
    c.set('p4', { name: 'Mina Shah', phone: '+919800000004', planId: 'removed' })
    fs.collection('clinics/c1/appointments').doc('a1').set({ patientId: 'p3', status: 'BOOKED', startTime: new Date('2026-11-05T04:30:00Z') })
  })
  it('filters by plan, alone and together with the search and another chip', async () => {
    expect(await names('')).toHaveLength(4)
    expect(await names(`plan=${HHP.id}`)).toEqual(['Asha Rao', 'Ravi Shah'])
    expect(await names(`plan=${HHP.id}&q=asha`)).toEqual(['Asha Rao'])
    expect(await names(`plan=${HHP.id}&filter=upcoming`)).toEqual(['Ravi Shah'])
    expect(await names(`plan=${GOLD.id}`)).toEqual([])
  })
  it('counts the filtered patients and sends each one\'s plan', async () => {
    const body = await (await search(`plan=${HHP.id}&limit=1`)).json()
    expect(body).toMatchObject({ total: 2, totalAll: 4 })
    expect(body.patients[0].plan).toEqual(HHP)
    expect((await (await search('q=mina')).json()).patients[0].plan).toBeNull()
  })
  it('exports the filtered list with a Plan column', async () => {
    const lines = (await (await search(`plan=${HHP.id}&export=csv`)).text()).split('\r\n')
    expect(lines[0]).toContain('Gender,Plan,Email')
    expect(lines).toHaveLength(3)
    expect(lines[1]).toContain(',HHP,')
  })
  it('gives the calendar each patient\'s plan', async () => {
    fs.collection('clinics/c1/appointments').doc('a1').update({ doctorId: 'c1', endTime: new Date('2026-11-05T05:00:00Z') })
    const { appointments } = await (await calendarRoute(new Request('http://x/api/doctor/appointments'))).json()
    expect(appointments[0].patient.plan).toEqual(HHP)
  })
  it('gives the calendar only the visits that start in the range it asks for', async () => {
    const add = (id: string, start: string, end: string) => fs.collection('clinics/c1/appointments').doc(id).set({ doctorId: 'c1', status: 'BOOKED', startTime: new Date(start), endTime: new Date(end) })
    add('before', '2026-12-09T18:00:00Z', '2026-12-09T18:15:00Z')
    add('morning', '2026-12-10T04:00:00Z', '2026-12-10T04:15:00Z')
    add('past-midnight', '2026-12-10T18:15:00Z', '2026-12-10T18:45:00Z') // 23:45 to 00:15 in India
    add('after', '2026-12-11T04:00:00Z', '2026-12-11T04:15:00Z')
    const day = 'from=2026-12-09T18:30:00.000Z&to=2026-12-10T18:29:59.999Z'
    const { appointments } = await (await calendarRoute(new Request(`http://x/api/doctor/appointments?${day}`))).json()
    expect(appointments.map((a: { id: string }) => a.id)).toEqual(['morning', 'past-midnight'])
  })
})

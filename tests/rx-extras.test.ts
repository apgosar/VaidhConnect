import { describe, it, expect, vi, beforeEach } from 'vitest'
import { FakeFirestore, fakeTenantDb } from './helpers/fakeFirestore'

const h = vi.hoisted(() => ({ db: null as any, session: null as any }))
vi.mock('@/lib/db/tenant', () => ({ tenantDb: () => h.db }))
vi.mock('@/lib/tenant/resolve', () => ({ getTenant: async () => ({ clinicId: 'c1', storage: 'scoped', timezone: 'Asia/Kolkata' }) }))
vi.mock('@/lib/auth/session', () => ({ getSession: async () => h.session }))
vi.mock('@/lib/audit', () => ({ audit: vi.fn(async () => {}) }))
vi.mock('@/lib/storage', () => ({ tenantPath: () => '', uploadFile: vi.fn(), deleteFile: vi.fn(), downloadFile: async () => null }))

import { POST } from '@/app/api/prescriptions/route'
import { GET as complaintsRoute } from '@/app/api/prescriptions/complaints/route'
import { PATCH as patchProfile } from '@/app/api/doctor/profile/route'
import { createQuickConsult } from '@/lib/modules/quickConsult'
import { readComplaintCatalog } from '@/lib/modules/complaintCatalog'
import { fillFromPast, matchPastRx, pastRxLines, undoFill, type PastRx } from '@/lib/pastRx'
import { rememberMedicines, searchMedicines } from '@/lib/modules/medicineCatalog'
import { complaintAt, countComplaints, matchComplaints, replaceComplaint } from '@/lib/complaints'
import { cleanRxSettings, consultationLabel, isRemoteVisit, rxSettingsOrDefault } from '@/lib/rxSettings'
import { cleanVitals, vitalsText } from '@/lib/vitals'
import { emptyRx, rxFromStored, rxHasContent, rxToPayload } from '@/lib/rxContent'
import { PrescriptionDocument } from '@/lib/pdf/prescriptionDocument'

const listComplaints = async (db: any, now?: Date) => (await readComplaintCatalog(db, now)).complaints
const tenant = { clinicId: 'c1', storage: 'scoped' as const, timezone: 'Asia/Kolkata' }
const med = { name: 'Crocin', genericName: 'Paracetamol', dosage: '1 tablet', frequency: '1-0-1', duration: '3 days' }
const json = (method: string, body: unknown) => new Request('http://x/x', { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
const save = async (body: Record<string, unknown>) => (await POST(json('POST', { appointmentId: 'a1', patientId: 'p1', medicines: [med], ...body })))!
const all = async (c: string) => (await h.db.col(c).get()).docs.map((d: any) => d.data())

beforeEach(async () => {
  h.db = fakeTenantDb(new FakeFirestore()); h.session = { uid: 'u1', role: 'OWNER' }
  await h.db.profile().set({ name: 'A', slotDurationMins: 15 })
  await h.db.col('appointments').doc('a1').set({ patientId: 'p1', startTime: new Date('2026-11-02T04:30:00Z'), chiefComplaint: 'Fever, Dry cough' })
})

const extras = { consultationType: ' Home visit ', history: ' Diabetic ', investigationsDone: ' Hb 11 ', vitals: { pulse: ' 76 ', bp: '120/80', spo2: '', rr: '', temperature: null } }

describe('saving the new fields', () => {
  it('stores them on the prescription, and the consultation type on the visit', async () => {
    expect((await save(extras)).status).toBe(201)
    expect((await all('prescriptions'))[0]).toMatchObject({ history: 'Diabetic', investigationsDone: 'Hb 11', vitals: { pulse: '76', bp: '120/80', spo2: '' }, medicines: [med] })
    expect((await all('appointments'))[0].consultationType).toBe('Home visit')
  })
  it('clears them when sent blank, and leaves the type alone when an older client omits it', async () => {
    await save(extras); await save({})
    expect((await all('appointments'))[0].consultationType).toBe('Home visit')
    await save({ consultationType: null, history: null, vitals: null })
    expect((await all('appointments'))[0].consultationType).toBeNull()
    expect((await all('prescriptions'))[0]).toMatchObject({ history: null, vitals: null, investigationsDone: null })
  })
  it('works the same from Quick prescription, even with vitals alone', async () => {
    await h.db.col('patients').doc('p1').set({ name: 'Asha' })
    const r = await createQuickConsult(tenant, 'u1', { patientId: 'p1', medicines: [], ...extras, history: null, investigationsDone: null })
    expect((await h.db.col('appointments').doc(r.appointmentId).get()).data().consultationType).toBe('Home visit')
    expect((await h.db.col('prescriptions').doc(r.prescriptionId).get()).data().vitals.bp).toBe('120/80')
  })
  it('refuses an overlong vital', async () => {
    expect((await save({ vitals: { pulse: 'x'.repeat(21) } })).status).toBe(400)
  })
  it('round-trips through the form', () => {
    const rx = { ...emptyRx(), history: 'Asthma', consultationType: 'At clinic', vitals: { ...emptyRx().vitals, rr: '16' } }
    const p = rxToPayload(rx)
    expect(rxFromStored(p, null, p.consultationType)).toMatchObject({ history: 'Asthma', consultationType: 'At clinic', vitals: { rr: '16' } })
    expect(rxHasContent(rx)).toBe(true)
    expect(rxHasContent({ ...emptyRx(), consultationType: 'At clinic' } as any)).toBe(false)
  })
  it('remembers the generic name, and does not lose it when it is left out later', async () => {
    await rememberMedicines(h.db, [med]); await rememberMedicines(h.db, [{ ...med, genericName: '' }])
    expect((await searchMedicines(h.db, 'cro'))[0]).toMatchObject({ name: 'Crocin', genericName: 'Paracetamol', uses: 2 })
  })
})

describe('chief complaint suggestions', () => {
  it('covers every past visit, then newly saved ones straight away', async () => {
    await h.db.col('appointments').doc('a2').set({ patientId: 'p2', chiefComplaint: 'fever' })
    await h.db.col('appointments').doc('a3').set({ patientId: 'p2' })
    expect((await (await complaintsRoute())!.json()).complaints).toEqual([{ text: 'Fever', uses: 2 }, { text: 'Dry cough', uses: 1 }])
    await save({ chiefComplaint: 'Fever, Back pain' })
    expect((await listComplaints(h.db)).map(c => c.text)).toEqual(['Fever', 'Dry cough', 'Back pain'])
  })
  it('recounts after a day', async () => {
    await listComplaints(h.db)
    await h.db.col('appointments').doc('a2').set({ chiefComplaint: 'Rash' })
    expect(await listComplaints(h.db)).toHaveLength(2)
    expect(await listComplaints(h.db, new Date(Date.now() + 25 * 3600_000))).toHaveLength(3)
  })
  it('needs a login and the right to prescribe', async () => {
    h.session = { uid: 'u2', role: 'STAFF' }; expect((await complaintsRoute())!.status).toBe(403)
    h.session = null; expect((await complaintsRoute())!.status).toBe(401)
  })
  it('matches starts first, then later words, and only from two letters', () => {
    const list = countComplaints(['Dry cough', 'Cough', 'Cough with fever', 'Discouraged'])
    expect(matchComplaints(list, 'cou').map(c => c.text)).toEqual(['Cough', 'Cough with fever', 'Dry cough'])
    expect(matchComplaints(list, 'c')).toEqual([])
  })
  it('replaces only the complaint at the cursor', () => {
    expect(replaceComplaint('Fever, co', 9, 'Cough')).toBe('Fever, Cough')
    expect(replaceComplaint('fe, Cough', 2, 'Fever')).toBe('Fever, Cough')
    expect(replaceComplaint('Fever\nco', 8, 'Cough')).toBe('Fever\nCough')
    expect(replaceComplaint(',x', 0, 'Fever')).toBe('Fever,x')
    expect(complaintAt('', 0).text).toBe('')
  })
})

describe('prescription field settings', () => {
  it('has every field on with three types until the clinic decides', () => {
    expect(rxSettingsOrDefault(undefined)).toEqual({ vitals: true, history: true, investigationsDone: true, consultationType: true, consultationTypes: ['At clinic', 'Teleconsultation', 'Home visit'] })
  })
  it('cleans the options, and refuses an enabled field with none', () => {
    expect(cleanRxSettings({ vitals: false, consultationTypes: [' Camp ', 'camp', ''] })).toMatchObject({ vitals: false, consultationTypes: ['Camp'] })
    expect(typeof cleanRxSettings({ consultationType: true, consultationTypes: [] })).toBe('string')
    expect(cleanRxSettings({ consultationType: false, consultationTypes: [] })).toMatchObject({ consultationTypes: [] })
    for (const bad of [null, 'x', [], { vitals: 'no' }, { consultationTypes: [1] }, { consultationTypes: ['x'.repeat(61)] }]) expect(typeof cleanRxSettings(bad)).toBe('string')
  })
  it('is saved from Settings', async () => {
    expect((await patchProfile(json('PATCH', { rxSettings: { vitals: false } })))!.status).toBe(200)
    expect((await h.db.profile().get()).data().rxSettings.vitals).toBe(false)
    expect((await patchProfile(json('PATCH', { rxSettings: { consultationTypes: [] } })))!.status).toBe(400)
  })
  it('lets the chosen type override how the visit was recorded', () => {
    expect(consultationLabel({ visitType: 'TELECONSULTATION' })).toBe('Phone / video')
    expect(isRemoteVisit({ visitType: 'TELECONSULTATION', consultationType: 'Home visit' })).toBe(false)
    expect(isRemoteVisit({ consultationType: 'Teleconsultation' })).toBe(true)
  })
})

function textOf(n: any): string[] {
  if (n == null || typeof n === 'boolean') return []
  if (typeof n !== 'object') return [String(n)]
  if (Array.isArray(n)) return n.flatMap(textOf)
  return typeof n.type === 'function' && /^Medicine/.test(n.type.name) ? textOf(n.type(n.props)) : textOf(n.props?.children)
}
describe('the printed prescription', () => {
  const words = (rx: object, visit: object = {}) => textOf(PrescriptionDocument({
    prescription: { id: 'rx1', medicines: [med], ...rx }, patient: { name: 'A' }, visit: { dateText: 'd', ...visit }, doctor: { name: 'A', clinicName: 'C' },
  })).join(' | ')
  it('shows what was filled in, and no empty headings', () => {
    const t = words({ history: 'Asthma', investigationsDone: 'Hb 11', vitals: { pulse: '76', temperature: '37 C' } }, { consultationType: 'Teleconsultation' })
    for (const w of ['Asthma', 'Hb 11', 'Vitals | Pulse | 76 /min | Temperature | 37 C', 'CONSULTATION TYPE | Teleconsultation', 'Crocin', 'Paracetamol']) expect(t).toContain(w)
    const none = words({})
    for (const w of ['History', 'Vitals', 'Investigations Done', 'CONSULTATION TYPE', 'CONTACT']) expect(none).not.toContain(w)
  })
  it('adds units only to plain numbers', () => {
    expect(vitalsText({ bp: '120/80', spo2: '98% on air' })).toBe('BP 120/80 mmHg, SpO2 98% on air')
    expect(cleanVitals({ bp: ' ' })).toBeNull()
  })
})

describe('past prescriptions for a complaint', () => {
  const past = async () => (await readComplaintCatalog(h.db)).prescriptions
  it('covers those already written, with the treatment only and nothing about the patient', async () => {
    await save({ diagnosis: 'Viral fever', advice: ['Rest'], history: 'SECRET', notes: 'SECRET', vitals: { bp: '1' }, onExamination: 'SECRET' })
    const [p] = await past()
    expect(p).toMatchObject({ complaint: 'Fever, Dry cough', diagnosis: 'Viral fever', medicines: [med], advice: ['Rest'], uses: 1 })
    expect(JSON.stringify([...await all('cache'), p])).not.toMatch(/SECRET|p1|vitals/)
  })
  it('adds a new one at once, replaces it when edited, and drops it when the complaint is removed', async () => {
    await past()
    await save({ diagnosis: 'Flu' }); expect((await past()).map(p => p.diagnosis)).toEqual(['Flu'])
    await save({ diagnosis: 'Dengue' }); expect((await past()).map(p => p.diagnosis)).toEqual(['Dengue'])
    await save({ diagnosis: 'Dengue', chiefComplaint: null }); expect(await past()).toEqual([])
  })
  it('offers the same treatment once, with how often it was used', async () => {
    await h.db.col('appointments').doc('a2').set({ patientId: 'p1', startTime: new Date('2026-11-02T04:30:00Z'), chiefComplaint: 'Fever, Dry cough' })
    await save({}); await save({ appointmentId: 'a2' })
    expect((await past()).map(p => p.uses)).toEqual([2])
  })
  it('rebuilds a cache made before prescriptions were kept in it', async () => {
    await save({}); await h.db.col('cache').doc('chief_complaints').set({ builtAtMs: Date.now(), items: [] })
    expect(await past()).toHaveLength(1)
  })

  const P = (complaint: string, lastUsedMs: number, more: Partial<PastRx> = {}): PastRx =>
    ({ complaint, lastUsedMs, uses: 1, diagnosis: '', medicines: [med], investigations: '', advice: [], adviceOther: '', ...more })
  it('matches as it is typed, when typed in full, and with more words after it', () => {
    const list = [P('Cough', 3), P('Fever', 1), P('Fever, Cough', 2), P('High fever', 9)]
    const find = (t: string, box = t) => matchPastRx(list, t, box).map(m => m.past.complaint)
    expect(find('fev')).toEqual(['Fever, Cough', 'Fever', 'High fever'])
    expect(find('Fever for 3 days')).toEqual(['Fever, Cough', 'Fever'])
    expect(find('cough', 'Fever, cough')).toEqual(['Fever, Cough', 'Cough'])
    expect(find('f')).toEqual([])
  })
  it('fills empty fields only, lets another choice replace the last, and can be undone', () => {
    const start = { ...emptyRx(), diagnosis: 'Mine' }
    const a = fillFromPast(start, P('x', 1, { diagnosis: 'A', investigations: 'CBC' }))
    expect(a.patch).toEqual({ medicines: [med], investigations: 'CBC' }); expect(a.kept).toEqual(['diagnosis'])
    const afterA = { ...start, ...a.patch }
    const b = fillFromPast(afterA, P('x', 1, { medicines: [{ ...med, name: 'B' }] }), a.patch)
    expect({ ...afterA, ...b.patch }).toMatchObject({ diagnosis: 'Mine', investigations: '', medicines: [{ name: 'B' }] })
    const edited = { ...afterA, investigations: 'CBC, LFT' }
    expect({ ...edited, ...undoFill(edited, a.patch, start) }).toMatchObject({ investigations: 'CBC, LFT', medicines: start.medicines })
  })
  it('is described in full before it is chosen', () => {
    expect(pastRxLines(P('x', 1, { diagnosis: 'Flu', investigations: 'CBC', advice: ['Rest'], adviceOther: 'Fluids' })))
      .toEqual(['Diagnosis: Flu', 'Medicines: Crocin (1 tablet, 1-0-1, 3 days)', 'Investigations: CBC', 'Advice: Rest; Fluids'])
  })
})

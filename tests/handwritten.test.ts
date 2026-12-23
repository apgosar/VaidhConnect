import { describe, it, expect, vi, beforeEach } from 'vitest'
import sharp from 'sharp'
import * as mupdf from 'mupdf'
import { FakeFirestore, fakeTenantDb } from './helpers/fakeFirestore'

const h = vi.hoisted(() => {
  process.env.GUPSHUP_API_KEY = 'test-key'
  process.env.GUPSHUP_APP_NAME = 'TestApp'
  process.env.GUPSHUP_SOURCE = '17111096090'
  return { db: null as any, session: null as any, patient: null as any, files: new Map<string, Buffer>() }
})
const tenant = { clinicId: 'c1', storage: 'scoped' as const, timezone: 'Asia/Kolkata' }
vi.mock('@/lib/db/tenant', () => ({ tenantDb: () => h.db }))
vi.mock('@/lib/tenant/resolve', () => ({ getTenant: async () => ({ clinicId: 'c1', storage: 'scoped', timezone: 'Asia/Kolkata' }) }))
vi.mock('@/lib/auth/session', () => ({ getSession: async () => h.session }))
vi.mock('@/lib/auth/patientPin', () => ({ getPatientSession: async () => h.patient }))
vi.mock('@/lib/audit', () => ({ audit: vi.fn(async () => {}) }))
vi.mock('@/lib/storage', () => ({
  tenantPath: (_t: unknown, p: string) => `clinics/c1/${p}`,
  uploadFile: vi.fn(async (b: Buffer, path: string) => { h.files.set(path, b); return path }),
  deleteFile: vi.fn(async (path: string) => { h.files.delete(path) }),
  getSignedDownloadUrl: vi.fn(async (path: string) => `https://signed.example/${path}`),
  downloadFile: vi.fn(async (path: string) => h.files.get(path) ?? null),
}))

import { POST as savePost } from '@/app/api/prescriptions/route'
import { POST as share } from '@/app/api/prescriptions/[id]/whatsapp/route'
import { GET as clinicPdf } from '@/app/api/prescriptions/[id]/pdf/route'
import { GET as patientPdf } from '@/app/api/patient/prescriptions/[appointmentId]/pdf/route'
import { GET as history } from '@/app/api/doctor/patients/[id]/history/route'
import { addScan, removeScan } from '@/lib/modules/rxScans'
import { listMyPrescriptions } from '@/lib/modules/patientAccess'
import { GUPSHUP_TEMPLATE_IDS, GUPSHUP_TEMPLATE_PARAM_COUNTS } from '@/lib/whatsappTemplates'

const realFetch = globalThis.fetch
const gupshup = vi.fn(async (_url: string, _init: any) => Response.json({ status: 'submitted', messageId: 'gs-1' }, { status: 202 }))
const med = { name: 'Paracetamol', dosage: '500 mg', frequency: 'BD', duration: '3 days' }
const TYPED = { chiefComplaint: 'SECRETCOMPLAINT', diagnosis: 'SECRETDIAGNOSIS', history: 'SECRETHISTORY', notes: 'SECRETNOTES', medicines: [med], followUpDate: '2026-11-20', vitals: { bp: '120/80' } }
const photo = async (w = 600, ht = 900) => { const data = await sharp({ create: { width: w, height: ht, channels: 3, background: '#888' } }).jpeg().toBuffer(); return { size: data.length, data } }
const save = async (body: object = TYPED): Promise<string> => {
  const res = await savePost(new Request('http://x', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ appointmentId: 'a1', patientId: 'p1', ...body }) }))
  expect(res!.status).toBe(201)
  return (await res!.json()).prescription.id
}
const send = (id: string) => share(new Request('http://x', { method: 'POST' }), { params: Promise.resolve({ id }) })
const preview = (id: string, qs = '') => clinicPdf(new Request(`http://x/pdf${qs}`), { params: Promise.resolve({ id }) })
const mine = () => patientPdf(new Request('http://x'), { params: Promise.resolve({ appointmentId: 'a1' }) })
const appt = async () => (await h.db.col('appointments').doc('a1').get()).data()
/** Pages, their sizes and every word in the PDF, read back with a real PDF reader. */
const read = (buf: Uint8Array) => {
  const doc = mupdf.Document.openDocument(buf, 'application/pdf')
  const pages = Array.from({ length: doc.countPages() }, (_, i) => doc.loadPage(i))
  return { text: pages.map(p => p.toStructuredText('').asText()).join('\n'), landscape: pages.map(p => { const [x0, y0, x1, y1] = p.getBounds(); return x1 - x0 > y1 - y0 }) }
}
const sentForms = () => gupshup.mock.calls.map(c => Object.fromEntries(new URLSearchParams(c[1].body)))
const sharedPdf = () => [...h.files.entries()].find(([k]) => k.startsWith('shares/'))?.[1]

beforeEach(async () => {
  const phone = '+919800000001'
  h.db = fakeTenantDb(new FakeFirestore()); h.session = { uid: 'u1', role: 'DOCTOR' }; h.files.clear()
  h.patient = { phone, accessId: 'x', verified: true }
  GUPSHUP_TEMPLATE_IDS.handwritten_prescription_share = 'tpl-handwritten'
  await h.db.profile().set({ name: 'Dr. Mehta', clinicName: 'Shah Clinic', phone: '+919900000000' })
  await h.db.col('patients').doc('p1').set({ name: 'Asha Rao', phone })
  await h.db.col('appointments').doc('a1').set({ patientId: 'p1', status: 'BOOKED', startTime: new Date('2026-11-02T04:30:00Z') })
  gupshup.mockClear()
  // Only WhatsApp is faked: the PDF libraries load their WebAssembly through fetch.
  vi.stubGlobal('fetch', async (url: any, init?: any) => (String(url).startsWith('https://api.gupshup.io/') ? gupshup(url, init) : realFetch(url, init)))
})

describe('a handwritten prescription', () => {
  it('sends its own template with five values in order, and a PDF of only the photos', async () => {
    await addScan(tenant, 'a1', 'u1', await photo())
    await addScan(tenant, 'a1', 'u1', await photo(900, 600))
    const res = await send(await save())
    expect(res.status).toBe(200)
    const [form] = sentForms()
    expect(JSON.parse(form.template)).toEqual({ id: 'tpl-handwritten', params: ['Asha Rao', 'Mehta', 'Shah Clinic', '02 Nov 2026, 10:00 AM', '+919900000000'] })
    expect(GUPSHUP_TEMPLATE_PARAM_COUNTS.handwritten_prescription_share).toBe(5)
    expect(JSON.parse(form.message).type).toBe('document')

    const pdf = read(sharedPdf()!)
    expect(pdf.landscape).toEqual([false, true])
    expect(pdf.text.trim()).toBe('')
    const everything = JSON.stringify(form) + sharedPdf()!.toString('latin1') + JSON.stringify((await h.db.col('whatsapp_logs').get()).docs.map((d: any) => d.data()))
    expect(everything).not.toMatch(/SECRET|Paracetamol|2026-11-20/)
  })

  it('is the photos everywhere else too: the clinic preview, on letterhead, and the patient\'s own download', async () => {
    await addScan(tenant, 'a1', 'u1', await photo())
    const id = await save()
    for (const res of [await preview(id, '?inline=1'), await preview(id, '?mode=preprinted'), await mine()]) {
      expect(res.status).toBe(200)
      expect(read(new Uint8Array(await res.arrayBuffer())).text.trim()).toBe('')
    }
  })

  it('can be saved with the photo alone', async () => {
    await addScan(tenant, 'a1', 'u1', await photo())
    expect((await send(await save({ medicines: [] }))).status).toBe(200)
  })

  it('sends nothing, and never the typed fields, once its photo is gone', async () => {
    const scan = await addScan(tenant, 'a1', 'u1', await photo())
    const id = await save()
    expect(await listMyPrescriptions(tenant, h.patient)).toHaveLength(1)
    await removeScan(tenant, 'a1', scan.id)
    const res = await send(id)
    expect(res.status).toBe(409)
    expect((await res.json()).error).toMatch(/add the photo again/)
    expect((await preview(id)).status).toBe(409)
    expect((await mine()).status).toBe(404)
    expect(await listMyPrescriptions(tenant, h.patient)).toHaveLength(0)
    expect(gupshup).not.toHaveBeenCalled()
    expect(sharedPdf()).toBeUndefined()
  })

  it('sends nothing when even one page cannot be read', async () => {
    await addScan(tenant, 'a1', 'u1', await photo())
    const second = await addScan(tenant, 'a1', 'u1', await photo())
    const id = await save()
    h.files.set(second.path, Buffer.from('damaged'))
    expect((await send(id)).status).toBe(409)
    h.files.delete(second.path)
    expect((await send(id)).status).toBe(409)
    expect(gupshup).not.toHaveBeenCalled()
  })

  it('goes back to the typed prescription only when it is saved again without photos', async () => {
    const scan = await addScan(tenant, 'a1', 'u1', await photo())
    await save(); await removeScan(tenant, 'a1', scan.id)
    expect((await send(await save())).status).toBe(200)
    expect(JSON.parse(sentForms()[0].template).id).toBe(GUPSHUP_TEMPLATE_IDS.prescription_share)
    expect(read(sharedPdf()!).text).toContain('SECRETDIAGNOSIS')
  })

  it('says so, and sends nothing, until the template has been approved and added', async () => {
    delete GUPSHUP_TEMPLATE_IDS.handwritten_prescription_share
    await addScan(tenant, 'a1', 'u1', await photo())
    const res = await send(await save())
    expect(res.status).toBe(502)
    expect((await res.json()).error).toMatch(/not set up yet/)
    expect(gupshup).not.toHaveBeenCalled()
  })
})

describe('an older prescription whose photos were kept as clinic records only', () => {
  it('is still the typed prescription, and its photos stay private', async () => {
    const id = await save() // saved before any photo, like every prescription from before this feature
    await addScan(tenant, 'a1', 'u1', await photo())
    await h.db.col('prescriptions').doc(id).update({ handwritten: undefined })
    expect((await appt()).rxScans).toHaveLength(1)
    expect((await send(id)).status).toBe(200)
    expect(JSON.parse(sentForms()[0].template).params).toHaveLength(4)
    expect(read(sharedPdf()!).text).toContain('SECRETDIAGNOSIS')
    expect(read(new Uint8Array(await (await mine()).arrayBuffer())).text).toContain('SECRETDIAGNOSIS')
  })
})

describe('the patient\'s history', () => {
  const visits = async () => (await (await history(new Request('http://x'), { params: Promise.resolve({ id: 'p1' }) })).json()).appointments
  it('gives the doctor everything that was noted, at a glance', async () => {
    await addScan(tenant, 'a1', 'u1', await photo()); await save()
    const [v] = await visits()
    expect(v.chiefComplaint).toBe('SECRETCOMPLAINT')
    expect(v.prescription).toMatchObject({ diagnosis: 'SECRETDIAGNOSIS', handwritten: true })
    expect(v.prescription.details).toEqual([
      { label: 'History', value: 'SECRETHISTORY' }, { label: 'Vitals', value: 'BP 120/80 mmHg' }, { label: 'Medicines', value: 'Paracetamol 500 mg BD 3 days' },
      { label: 'Rx notes', value: 'SECRETNOTES' }, { label: 'Follow-up', value: '20 Nov 2026' },
    ])
  })
  it('does not give those details to the front desk', async () => {
    await save(); h.session = { uid: 'u2', role: 'STAFF' }
    const [v] = await visits()
    expect(v.prescription.details).toEqual([])
    expect(JSON.stringify(v)).not.toMatch(/SECRETHISTORY|SECRETNOTES|Paracetamol/)
  })
})

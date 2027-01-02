// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

vi.mock('next/navigation', () => ({ useParams: () => ({ id: 'a1' }), useRouter: () => ({ back: vi.fn(), push: vi.fn() }) }))

import AppointmentView from '@/app/doctor/(protected)/appointments/[id]/AppointmentView'
import { copyFromVisit } from '@/lib/pastRx'
import { emptyRx, rxFromStored } from '@/lib/rxContent'

const med = { name: 'Metformin', dosage: '500 mg', frequency: 'Twice a day', duration: '1 month' }
const PAST = {
  id: 'rx0', history: 'Diabetic for 5 years', vitals: { bp: '150/95' }, onExamination: 'OLD-EXAM', investigationsDone: 'OLD-RESULT', diagnosis: 'Type 2 diabetes',
  medicines: [med], investigations: 'HbA1c', advice: ['Walk daily'], adviceOther: 'Less sugar', notes: 'Carry glucose', followUpDate: '2026-10-20',
}
const PATIENT = { id: 'p1', name: 'Asha Rao', phone: '+919800000001', dob: '1990-11-05T00:00:00.000Z' }
const TODAY = { id: 'a1', startTime: '2026-11-05T04:30:00.000Z', endTime: '2026-11-05T04:45:00.000Z', status: 'BOOKED', patient: PATIENT }
const visit = (id: string, startTime: string, prescription: object | null) => ({ id, startTime, status: 'COMPLETED', prescription })

describe('copyFromVisit', () => {
  it('copies what was prescribed, never that day\'s readings or its follow-up date', () => {
    const patch = copyFromVisit(emptyRx(), rxFromStored(PAST, 'Sugar check'))
    expect(patch).toEqual({
      chiefComplaint: 'Sugar check', history: 'Diabetic for 5 years', diagnosis: 'Type 2 diabetes', medicines: [med],
      investigations: 'HbA1c', advice: ['Walk daily'], adviceOther: 'Less sugar', notes: 'Carry glucose',
    })
  })
  it('keeps today\'s complaint, and has nothing to copy from a visit with only readings', () => {
    expect(copyFromVisit({ ...emptyRx(), chiefComplaint: 'Cough' }, rxFromStored(PAST, 'Sugar check'))).not.toHaveProperty('chiefComplaint')
    expect(copyFromVisit(emptyRx(), rxFromStored({ vitals: { bp: '120/80' } }, 'Fever'))).toEqual({})
  })
})

function stub() {
  const posts: { url: string; body: any }[] = []
  const details = [{ label: 'Medicines', value: 'x' }]
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === 'POST') { posts.push({ url, body: init.body && JSON.parse(init.body as string) }); return Response.json({ prescription: { id: 'rx1' }, to: '+91*******001' }) }
    if (url === '/api/appointments/a1') return Response.json({ appointment: TODAY })
    if (url === '/api/appointments/a0') return Response.json({ appointment: { ...TODAY, id: 'a0', chiefComplaint: 'Sugar check', prescription: PAST } })
    if (url === '/api/appointments/b0') return Response.json({ appointment: { ...TODAY, id: 'b0', prescription: { id: 'rx9', diagnosis: 'Viral fever', medicines: [{ ...med, name: 'Paracetamol' }] } } })
    if (url === '/api/doctor/patients/p1/history') return Response.json({ appointments: [
      visit('a0', '2026-10-05T04:30:00.000Z', { id: 'rx0', diagnosis: 'Type 2 diabetes', details }),
      visit('b0', '2026-09-05T04:30:00.000Z', { id: 'rx9', diagnosis: 'Viral fever', details }),
      visit('c0', '2026-08-05T04:30:00.000Z', { id: 'rx8', handwritten: true, details: [] }),
    ] })
    return Response.json({})
  }))
  return posts
}
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

const medicine = () => screen.getAllByLabelText('Medicine name')[0] as HTMLInputElement
const openHistory = async (user: ReturnType<typeof userEvent.setup>) => user.click(await screen.findByRole('button', { name: /^History \(3\)/ }, { timeout: 4000 }))

describe('Copy Rx in the visit\'s history', () => {
  it('fills today\'s prescription, lets it be edited, and sends nothing until Save & share', async () => {
    const posts = stub(); const user = userEvent.setup()
    render(<AppointmentView canPrescribe />)
    await openHistory(user)
    expect(screen.getAllByRole('button', { name: /^Copy Rx/ })).toHaveLength(2) // not the photo-only visit
    await user.click(screen.getAllByRole('button', { name: /^Copy Rx/ })[0])
    expect(await screen.findByText(/Copied from the visit on 05 Oct 2026/)).toBeTruthy()
    expect(medicine().value).toBe('Metformin')
    expect(posts).toEqual([])
    await user.type(screen.getByLabelText('Diagnosis'), ', controlled')
    await user.click(screen.getByRole('button', { name: /Save & share on WhatsApp/ }))
    await screen.findByText(/Sent to/)
    expect(posts[0]).toMatchObject({ url: '/api/prescriptions', body: {
      appointmentId: 'a1', patientId: 'p1', chiefComplaint: 'Sugar check', diagnosis: 'Type 2 diabetes, controlled', medicines: [med], vitals: null, onExamination: null, investigationsDone: null, followUpDate: null,
    } })
  })

  it('Undo brings back what was there, and keeps what was changed since', async () => {
    stub(); const user = userEvent.setup()
    render(<AppointmentView canPrescribe />)
    await user.type(await screen.findByLabelText('Diagnosis'), 'Cold')
    await openHistory(user)
    await user.click(screen.getAllByRole('button', { name: /^Copy Rx/ })[0])
    await screen.findByText(/Copied from the visit/)
    await user.type(screen.getByLabelText('Additional Notes'), '!')
    await user.click(screen.getByRole('button', { name: 'Undo' }))
    expect((screen.getByLabelText('Diagnosis') as HTMLTextAreaElement).value).toBe('Cold')
    expect(medicine().value).toBe('')
    expect((screen.getByLabelText('Additional Notes') as HTMLTextAreaElement).value).toBe('Carry glucose!')
  })

  it('copying another visit replaces the first copy instead of mixing the two', async () => {
    stub(); const user = userEvent.setup()
    render(<AppointmentView canPrescribe />)
    await openHistory(user)
    await user.click(screen.getAllByRole('button', { name: /^Copy Rx/ })[0])
    await screen.findByText(/Copied from the visit on 05 Oct/)
    await openHistory(user)
    await user.click(screen.getAllByRole('button', { name: /^Copy Rx/ })[1])
    await screen.findByText(/Copied from the visit on 05 Sep/)
    expect(medicine().value).toBe('Paracetamol')
    expect((screen.getByLabelText('Additional Notes') as HTMLTextAreaElement).value).toBe('')
  })

  it('is not offered to staff who cannot prescribe', async () => {
    stub(); const user = userEvent.setup()
    render(<AppointmentView canPrescribe={false} />)
    await openHistory(user)
    expect(screen.queryByRole('button', { name: /^Copy Rx/ })).toBeNull()
  })
})

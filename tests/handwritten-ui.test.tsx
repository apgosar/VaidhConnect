// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, waitFor, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

vi.mock('next/navigation', () => ({ useParams: () => ({ id: 'a1' }), useRouter: () => ({ back: vi.fn(), push: vi.fn() }) }))

import AppointmentView from '@/app/doctor/(protected)/appointments/[id]/AppointmentView'
import AppointmentHistoryList from '@/components/doctor/AppointmentHistoryList'

const SCAN = { id: 's1', url: 'https://files.test/s1.jpg', uploadedAt: '2026-11-05T05:00:00.000Z' }
const APPT = {
  id: 'a1', startTime: '2026-11-05T04:30:00.000Z', endTime: '2026-11-05T04:45:00.000Z', status: 'BOOKED',
  patient: { id: 'p1', name: 'Asha Rao', phone: '+919800000001', dob: '1990-11-05T00:00:00.000Z' },
}

/** `upload` answers the photo upload; `serverHasPhoto` is what the server finds on the visit when it saves. */
function stub({ scans = [] as object[], prescription, upload, serverHasPhoto }: { scans?: object[]; prescription?: object; upload?: () => Promise<Response>; serverHasPhoto?: boolean } = {}) {
  const posts: string[] = []
  let saved = prescription
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === 'POST') posts.push(url)
    if (url === '/api/appointments/a1/rx-scans') {
      if (init?.method !== 'POST') return Response.json({ scans })
      const res = await (upload ? upload() : Promise.resolve(Response.json({ scans: [SCAN] }, { status: 201 })))
      if (res.ok) scans = [SCAN]
      return res
    }
    if (url === '/api/appointments/a1') return Response.json({ appointment: { ...APPT, prescription: saved } })
    if (url === '/api/prescriptions') {
      saved = { id: 'rx1', medicines: [], handwritten: serverHasPhoto ?? scans.length > 0 }
      return Response.json({ prescription: saved }, { status: 201 })
    }
    if (url === '/api/prescriptions/rx1/whatsapp') return Response.json({ ok: true, to: '+91*******001' })
    return Response.json({})
  }))
  return posts
}
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

const open = async () => { render(<AppointmentView canPrescribe />); await screen.findByRole('heading', { name: 'Prescription' }) }
const addPhoto = () => fireEvent.change(screen.getByLabelText('Choose prescription photos from the gallery'), { target: { files: [new File([new Uint8Array([0xff, 0xd8, 0xff])], 'rx.jpg', { type: 'image/jpeg' })] } })
const shareButton = () => screen.getByRole('button', { name: /Save & share on WhatsApp/ })

describe('sharing a handwritten prescription', () => {
  it('needs only the photo, and says the patient gets nothing else', async () => {
    const posts = stub(); const user = userEvent.setup(); await open()
    expect(screen.queryByText(/patient gets only the photo/)).toBeNull()
    addPhoto()
    expect(await screen.findByText(/patient gets only the photo/)).toBeTruthy()
    await user.click(shareButton())
    expect(await screen.findByText('Handwritten prescription saved')).toBeTruthy()
    expect(posts).toEqual(['/api/appointments/a1/rx-scans', '/api/prescriptions', '/api/prescriptions/rx1/whatsapp'])
    expect(screen.queryByText('Print on letterhead')).toBeNull()
  })

  it('cannot save or send while the photo is still uploading', async () => {
    let finish!: (r: Response) => void
    stub({ upload: () => new Promise(r => { finish = r }) }); await open()
    addPhoto()
    const waiting = await screen.findByRole('button', { name: 'Adding the photo...' }) as HTMLButtonElement
    expect(waiting.disabled).toBe(true)
    expect((screen.getByRole('button', { name: /Save only/ }) as HTMLButtonElement).disabled).toBe(true)
    await waitFor(() => expect(finish).toBeTruthy())
    finish(Response.json({ scans: [SCAN] }, { status: 201 }))
    await waitFor(() => expect((shareButton() as HTMLButtonElement).disabled).toBe(false))
  })

  it('warns before sending the typed fields when the photo could not be added', async () => {
    const posts = stub({ upload: async () => Response.json({ error: 'Too large' }, { status: 400 }) }); const user = userEvent.setup(); await open()
    await user.type(screen.getAllByLabelText('Medicine name')[0], 'Paracetamol')
    addPhoto()
    await screen.findByText(/Too large/)
    await user.click(shareButton())
    expect(await screen.findByText(/patient would get what you typed instead/)).toBeTruthy()
    expect(posts).not.toContain('/api/prescriptions')
    await user.click(shareButton())
    await waitFor(() => expect(posts).toContain('/api/prescriptions/rx1/whatsapp'))
  })

  it('does not send when the server no longer has the photo it showed', async () => {
    const posts = stub({ scans: [SCAN], serverHasPhoto: false }); const user = userEvent.setup(); await open()
    await screen.findByText(/patient gets only the photo/)
    await user.click(shareButton())
    expect(await screen.findByText(/photo is no longer on this visit/)).toBeTruthy()
    expect(posts).not.toContain('/api/prescriptions/rx1/whatsapp')
  })

  it('lets a blurry photo be replaced while editing a saved prescription', async () => {
    stub({ scans: [SCAN], prescription: { id: 'rx1', medicines: [], handwritten: true } }); const user = userEvent.setup(); await open()
    await screen.findByText('Handwritten prescription saved')
    expect(screen.queryByRole('button', { name: /Take photo/ })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Edit prescription' }))
    expect(screen.getByRole('button', { name: /Take photo/ })).toBeTruthy()
  })
})

describe('the history list', () => {
  it('shows what the doctor noted, and marks a handwritten visit', () => {
    render(<AppointmentHistoryList appointments={[{ id: 'a1', startTime: APPT.startTime, status: 'COMPLETED', chiefComplaint: 'Cough',
      prescription: { id: 'rx1', diagnosis: 'Bronchitis', handwritten: true, details: [{ label: 'Vitals', value: 'BP 120/80 mmHg' }] } }]} />)
    for (const t of ['Cough', 'Bronchitis', 'Handwritten', 'Vitals:', 'BP 120/80 mmHg']) expect(screen.getByText(t, { exact: false })).toBeTruthy()
  })
})

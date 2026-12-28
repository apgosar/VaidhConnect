// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { render, screen, cleanup, waitFor, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { format } from 'date-fns'

vi.mock('next/navigation', async () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), useSearchParams: (await import('./helpers/searchParams')).useSearchParams }))

import NewAppointmentPage from '@/app/doctor/(protected)/appointments/new/page'
import CalendarPage from '@/app/doctor/(protected)/calendar/page'
import { resetAddress } from './helpers/searchParams'
import PatientsClient from '@/app/doctor/(protected)/patients/PatientsClient'
import { EditPatientDialog } from '@/components/doctor/EditPatientDialog'
import { PatientPlansSection } from '@/components/doctor/settings/PatientPlansSection'
import type { PatientPlan } from '@/lib/patientPlans'

const HHP: PatientPlan = { id: 'plan-hhp', name: 'Happy Health Plan', code: 'HHP', color: 'violet' }
const START = new Date(); START.setHours(12, 0, 0, 0)
const END = new Date(START.getTime() + 15 * 60_000)
const person = (id: string, name: string, plan: PatientPlan | null) => ({ id, name, phone: '+919822200000', dob: '1980-04-01T00:00:00.000Z', gender: 'MALE', plan, _count: { appointments: 1 } })

type Call = { url: string; init?: RequestInit }
function stub({ plans = [HHP], known = person('p9', 'Kiran Shah', null) }: { plans?: PatientPlan[]; known?: ReturnType<typeof person> } = {}) {
  const calls: Call[] = []
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url, init })
    if (url === '/api/doctor/profile') return Response.json({ doctor: { patientPlans: plans } })
    if (url === '/api/public/config') return Response.json({ config: { today: '2026-11-05', timezone: 'Asia/Kolkata', enableChiefComplaint: false } })
    if (url.startsWith('/api/patients/search')) return Response.json({ patients: [known], total: 1, totalAll: 5 })
    if (url.startsWith('/api/appointments?mode=slots')) return Response.json({ slots: [{ start: START.toISOString(), end: END.toISOString(), label: '09:00 AM' }] })
    if (url === '/api/appointments') return Response.json({ appointment: { id: 'a1' } }, { status: 201 })
    if (url === '/api/patients') return Response.json({ patient: {} })
    if (url.startsWith('/api/doctor/blocked-slots')) return Response.json({ blocks: [] })
    if (url.startsWith('/api/doctor/appointments')) return Response.json({ appointments: [
      { id: 'a1', startTime: START.toISOString(), endTime: END.toISOString(), status: 'BOOKED', patient: person('p1', 'Asha Rao', HHP) },
      { id: 'a2', startTime: START.toISOString(), endTime: END.toISOString(), status: 'BOOKED', patient: person('p2', 'Ravi Mehta', null) },
    ] })
    throw new Error('unexpected request ' + url)
  }))
  return calls
}
const body = (calls: Call[], url: string) => JSON.parse(calls.find(c => c.url === url && c.init?.method)!.init!.body as string)
beforeEach(() => { sessionStorage.clear(); resetAddress() })
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('New Appointment', () => {
  const pickKiranAndBook = async (choose?: string) => {
    const user = userEvent.setup()
    render(<NewAppointmentPage />)
    await user.type(await screen.findByLabelText(/^Name/), 'Kir')
    await user.click(await screen.findByRole('option', { name: /Kiran Shah/ }, { timeout: 4000 }))
    if (choose) await user.click(await screen.findByRole('radio', { name: choose }))
    await user.click(await screen.findByRole('button', { name: /09:00 AM/ }))
    await user.click(screen.getByRole('button', { name: /Book appointment/ }))
    await screen.findByText(/Appointment booked/)
  }
  it('marks a known patient, although their other details are locked', async () => {
    const calls = stub(); await pickKiranAndBook('HHP, Happy Health Plan')
    expect(body(calls, '/api/appointments')).toMatchObject({ patientId: 'p9', planId: HHP.id })
  })
  it('shows the plan a patient already has, and sends nothing about it when it is left alone', async () => {
    const calls = stub({ known: person('p9', 'Kiran Shah', HHP) }); await pickKiranAndBook()
    expect('planId' in body(calls, '/api/appointments')).toBe(false)
  })
  it('can take a patient off a plan', async () => {
    const calls = stub({ known: person('p9', 'Kiran Shah', HHP) }); await pickKiranAndBook('No plan')
    expect(body(calls, '/api/appointments').planId).toBeNull()
  })
  it('does not mention plans at a clinic that has none', async () => {
    const calls = stub({ plans: [] })
    render(<NewAppointmentPage />)
    await screen.findByLabelText(/^Name/)
    await waitFor(() => expect(calls.some(c => c.url === '/api/doctor/profile')).toBe(true))
    expect(screen.queryByText('Patient plan')).toBeNull()
  })
})

describe('Edit patient', () => {
  it('starts on the patient\'s plan and saves a change', async () => {
    const calls = stub(); const user = userEvent.setup()
    render(<EditPatientDialog open today="2026-11-05" onClose={() => {}} onSaved={() => {}} patient={{ id: 'p1', name: 'Asha Rao', phone: '+919800000001', dob: '1980-04-01', gender: 'FEMALE', planId: HHP.id, hasVisits: true }} />)
    expect((await screen.findByRole('radio', { name: 'HHP, Happy Health Plan' }) as HTMLInputElement).checked).toBe(true)
    await user.click(screen.getByRole('radio', { name: 'No plan' }))
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(body(calls, '/api/patients')).toMatchObject({ id: 'p1', planId: null }))
  })
})

describe('the calendar', () => {
  it('colours plan patients without a tag, and leaves the others as they were, in both views', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }))
    stub(); const user = userEvent.setup()
    render(<CalendarPage />)
    const card = (name: string) => screen.getByText(name).closest('[style*="background"]') as HTMLElement
    for (const view of ['Week', 'Day']) {
      await user.click(await screen.findByRole('button', { name: view }))
      await screen.findByText('Asha Rao')
      expect(screen.queryByText('HHP')).toBeNull()
      expect(screen.getByText('Happy Health Plan').className).toBe('sr-only')
      expect(card('Asha Rao').style.boxShadow).toContain('inset 4px')
      expect(card('Ravi Mehta').style.boxShadow).toBe('')
    }
  })
})

describe('the calendar, one day at a time', () => {
  const at = (days: number, hour: number) => { const d = new Date(START); d.setDate(d.getDate() + days); d.setHours(hour); return d }
  const visit = (id: string, name: string, days: number) => ({ id, startTime: at(days, 12).toISOString(), endTime: at(days, 13).toISOString(), status: 'BOOKED', patient: person(id, name, null) })
  const visits = [visit('a1', 'Asha Rao', 0), visit('a2', 'Ravi Mehta', 1)]
  const title = (days: number) => format(at(days, 12), 'EEEE, dd MMM yyyy')
  /** Answers like the server: only the visits between `from` and `to`. `hold` keeps a reply back until it is released. */
  const serve = (hold?: (from: Date) => Promise<void> | undefined) => {
    const ranges: { from: Date; to: Date }[] = []
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (url.startsWith('/api/doctor/blocked-slots')) return Response.json({ blocks: [] })
      const query = new URLSearchParams(url.split('?')[1])
      const from = new Date(query.get('from')!), to = new Date(query.get('to')!)
      ranges.push({ from, to })
      await hold?.(from)
      return Response.json({ appointments: visits.filter(v => new Date(v.startTime) >= from && new Date(v.startTime) <= to) })
    }))
    return ranges
  }
  const phone = () => vi.stubGlobal('matchMedia', () => ({ matches: true }))

  it('opens on today on a phone, loads only that day, and moves one day at a time', async () => {
    phone(); const ranges = serve(); const user = userEvent.setup()
    render(<CalendarPage />)
    await screen.findByText('Asha Rao')
    expect(screen.getByText(title(0))).toBeTruthy()
    expect(screen.queryByText('Ravi Mehta')).toBeNull()
    expect(ranges).toHaveLength(1)
    expect(ranges[0].to.getTime() - ranges[0].from.getTime()).toBeLessThan(25 * 3_600_000)

    await user.click(screen.getByRole('button', { name: 'Next day' }))
    await screen.findByText('Ravi Mehta')
    expect(screen.getByText(title(1))).toBeTruthy()
    expect(screen.queryByText('Asha Rao')).toBeNull()

    await user.click(screen.getByRole('button', { name: 'Next day' }))
    expect(await screen.findByText('No visits on this day')).toBeTruthy()

    await user.click(screen.getByRole('button', { name: 'Today' }))
    await screen.findByText('Asha Rao')
    await user.click(screen.getByRole('button', { name: 'Previous day' }))
    expect(await screen.findByText(title(-1))).toBeTruthy()
  })
  it('still moves seven days at a time in the week, which starts on the day that was open', async () => {
    phone(); serve(); const user = userEvent.setup()
    render(<CalendarPage />)
    await screen.findByText('Asha Rao')
    await user.click(screen.getByRole('button', { name: 'Week' }))
    const range = (days: number) => `${format(at(days, 12), 'dd MMM')} – ${format(at(days + 6, 12), 'dd MMM yyyy')}`
    expect(await screen.findByText(range(0))).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Next 7 days' }))
    expect(await screen.findByText(range(7))).toBeTruthy()
  })
  it('ignores a slow reply for a day that is no longer on screen', async () => {
    phone(); const user = userEvent.setup()
    let release = () => {}
    const slow = new Promise<void>(done => { release = done })
    const today = new Date(START); today.setHours(0, 0, 0, 0)
    serve(from => (from.getTime() === today.getTime() ? slow : undefined))
    render(<CalendarPage />)
    await user.click(await screen.findByRole('button', { name: 'Next day' }))
    await screen.findByText('Ravi Mehta')
    release()
    await new Promise(done => setTimeout(done, 50))
    expect(screen.getByText('Ravi Mehta')).toBeTruthy()
  })
})

describe('the Patients page', () => {
  it('filters by plan with one tap, keeps it for the export, and clears with another', async () => {
    const calls = stub(); const user = userEvent.setup()
    render(<PatientsClient canPrescribe />)
    const chip = await screen.findByRole('button', { name: 'HHP' })
    expect(chip.getAttribute('aria-pressed')).toBe('false')
    await user.click(chip)
    await waitFor(() => expect(calls.at(-1)!.url).toContain(`plan=${HHP.id}`))
    expect(screen.getByRole('link', { name: /Export CSV/ }).getAttribute('href')).toContain(`plan=${HHP.id}`)
    expect(await screen.findByText('1 of 5')).toBeTruthy()
    await user.click(chip)
    await waitFor(() => expect(calls.at(-1)!.url).not.toContain('plan='))
  })
})

describe('Settings → Patient Plans', () => {
  function Harness({ initial }: { initial?: PatientPlan[] }) {
    const [plans, setPlans] = useState(initial)
    return <><PatientPlansSection value={plans} onChange={setPlans} /><output data-testid="plans">{JSON.stringify(plans ?? null)}</output></>
  }
  const plans = () => JSON.parse(screen.getByTestId('plans').textContent!) as PatientPlan[]
  it('adds, renames, recolours and removes a plan', async () => {
    const user = userEvent.setup(); render(<Harness />)
    await user.click(screen.getByRole('button', { name: 'Add plan' }))
    await user.type(screen.getByLabelText('Plan name'), 'Happy Health Plan')
    await user.type(screen.getByLabelText('Short code'), 'HHP')
    fireEvent.change(screen.getByLabelText('Colour'), { target: { value: 'teal' } })
    expect(plans()).toMatchObject([{ name: 'Happy Health Plan', code: 'HHP', color: 'teal' }])
    await user.click(screen.getByRole('button', { name: 'Add plan' }))
    expect(new Set(plans().map(p => p.id)).size).toBe(2)
    expect(plans()[1].color).not.toBe('teal')
    await user.click(screen.getByRole('button', { name: 'Remove plan Happy Health Plan' }))
    expect(plans()).toHaveLength(1)
  })
})

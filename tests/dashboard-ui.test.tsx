// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, within } from '@testing-library/react'

const h = vi.hoisted(() => ({ role: 'OWNER', visits: [] as Record<string, unknown>[] }))
const ts = (iso: string) => ({ toDate: () => new Date(iso) })
vi.mock('next/navigation', () => ({ notFound: () => { throw new Error('not found') } }))
vi.mock('@/lib/auth/session', () => ({ getSession: async () => ({ uid: 'u1', role: h.role }) }))
vi.mock('@/lib/tenant/resolve', () => ({ getTenant: async () => ({ clinicId: 'c1', storage: 'scoped', timezone: 'Asia/Kolkata' }) }))
vi.mock('@/lib/whatsappStatus', () => ({ getUndeliverableWhatsAppPhones: async () => new Set(), isPatientWhatsAppUndeliverable: () => false }))
vi.mock('@/lib/db/tenant', () => {
  const doc = (id: string, data: Record<string, unknown>) => ({ id, exists: true, data: () => data })
  type Filter = [string, string, unknown]
  const query = (name: string, filters: Filter[] = []): Record<string, unknown> => ({
    where: (...f: Filter) => query(name, [...filters, f]),
    orderBy: () => query(name, filters),
    limit: () => query(name, filters),
    count: () => ({ get: async () => ({ data: () => ({ count: 42 }) }) }),
    doc: (id: string) => ({ get: async () => doc(id, { name: `Patient ${id}`, phone: '+919800000001' }) }),
    get: async () => {
      if (name === 'prescriptions') { const has = filters.some(f => f[2] === 'done'); return { empty: !has, docs: has ? [doc('rx1', {})] : [] } }
      if (name !== 'appointments') return { empty: true, docs: [] }
      const docs = h.visits.filter(v => filters.every(([field, op, value]) => {
        if (field === 'doctorId') return true
        if (field === 'status') return v.status === value
        const start = (v.startTime as { toDate: () => Date }).toDate()
        return op === '>=' ? start >= (value as Date) : op === '<=' ? start <= (value as Date) : start > (value as Date)
      })).map(v => doc(v.id as string, v))
      return { empty: docs.length === 0, docs }
    },
  })
  return { tenantDb: () => ({ profile: () => ({ get: async () => doc('c1', { name: 'Dr. Asha Rao', clinicName: 'Asha Clinic' }) }), col: (name: string) => query(name) }) }
})

import DoctorDashboard from '@/app/doctor/(protected)/dashboard/page'

const visit = (id: string, start: string, end: string, status = 'BOOKED') => ({ id, patientId: id, status, startTime: ts(start), endTime: ts(end) })
const page = async () => render(await DoctorDashboard())

beforeEach(() => {
  h.role = 'OWNER'
  h.visits = [
    visit('done', '2026-12-23T09:00:00+05:30', '2026-12-23T09:15:00+05:30', 'COMPLETED'),
    visit('cancelled', '2026-12-23T09:30:00+05:30', '2026-12-23T09:45:00+05:30', 'CANCELLED'),
    visit('soon', '2026-12-23T13:00:00+05:30', '2026-12-23T13:15:00+05:30'),
    visit('tomorrow', '2026-12-24T10:00:00+05:30', '2026-12-24T10:15:00+05:30'),
  ]
  vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-12-23T12:30:00+05:30'))
})
afterEach(() => { cleanup(); vi.useRealTimers() })

describe('the dashboard', () => {
  it('puts the next patient at the top, one click from the prescription', async () => {
    await page()
    const next = within(screen.getByRole('region', { name: /Next patient, 1:00 PM/ }))
    expect(next.getByText('Patient soon')).toBeTruthy()
    expect(next.getByRole('link', { name: 'Write prescription' }).getAttribute('href')).toBe('/doctor/appointments/soon?tab=prescription')
  })
  it('keeps finished visits on the timeline and leaves out cancelled ones and other days', async () => {
    const { container } = await page()
    const rows = [...container.querySelectorAll('.timeline-row')].map(r => [r.querySelector('a')!.textContent, r.getAttribute('data-stage')])
    expect(rows).toEqual([['Patient done', 'done'], ['Patient soon', 'next']])
    expect(screen.getByRole('link', { name: 'Visits today: 2' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Completed: 1' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Next 7 days: 1' })).toBeTruthy()
  })
  it('shows the type of every visit as a symbol before the name, without words', async () => {
    h.visits = [
      { ...h.visits[0], visitType: 'TELECONSULTATION' },
      { ...h.visits[2], consultationType: 'Home visit' },
      h.visits[3], // booked before the type was recorded: at the clinic
    ]
    const { container } = await page()
    const rows = [...container.querySelectorAll('.timeline-row p.min-w-0')]
    expect(rows.map(r => r.querySelector('[role="img"]')!.getAttribute('aria-label'))).toEqual(['Phone / video', 'Home visit'])
    expect(within(screen.getByRole('region', { name: /Next patient/ })).getByRole('img', { name: 'Home visit' })).toBeTruthy()
    expect(within(container.querySelector('#upcoming') as HTMLElement).getByRole('img', { name: 'At clinic' })).toBeTruthy()
    expect(container.textContent).not.toMatch(/At clinic|Home visit|Phone \/ video/)
  })
  it('offers the front desk the payment instead', async () => {
    h.role = 'STAFF'
    await page()
    expect(screen.getByRole('link', { name: 'Take payment' }).getAttribute('href')).toBe('/doctor/appointments/soon?tab=payment')
    expect(screen.queryByRole('link', { name: /Quick prescription/ })).toBeNull()
  })
  it('shows no next patient once the day is over', async () => {
    vi.setSystemTime(new Date('2026-12-23T20:00:00+05:30'))
    await page()
    expect(screen.queryByRole('region', { name: /Next patient|Now/ })).toBeNull()
    expect(screen.getByText('Not marked done')).toBeTruthy()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('Good Evening, Dr. Asha')
  })
})

// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

const h = vi.hoisted(() => ({ push: vi.fn(), load: vi.fn(), role: 'OWNER' }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: h.push }),
  notFound: () => { throw new Error('not found') },
  redirect: (to: string) => { throw new Error(`redirect ${to}`) },
}))
vi.mock('@/lib/auth/session', () => ({ getSession: async () => ({ uid: 'u1', role: h.role }) }))
vi.mock('@/lib/tenant/resolve', () => ({ getTenant: async () => ({ clinicId: 'c1', storage: 'scoped', timezone: 'Asia/Kolkata' }) }))
vi.mock('@/lib/modules/insights', () => ({ loadInsights: h.load }))

import InsightsPage from '@/app/doctor/(protected)/insights/page'
import { PeriodPicker } from '@/components/doctor/insights/PeriodPicker'
import { computeInsights, resolvePeriod, type InsightAppointment, type Period } from '@/lib/insights'

const NOW = new Date('2026-12-23T06:30:00Z')
const HHP = { id: 'hhp', name: 'Happy Health Plan', code: 'HHP', color: 'violet' as const }
const figures = (appointments: InsightAppointment[]) => (_: unknown, period: Period) => Promise.resolve(computeInsights({
  appointments, period, plans: [HHP], timezone: 'Asia/Kolkata', now: NOW,
  patients: [{ id: 'a', name: 'Asha', planId: 'hhp' }, { id: 'b', name: 'Bela' }],
  payments: [{ amount: 125000, mode: 'UPI', paidAt: new Date('2026-11-03T05:00:00Z') }],
}))
const page = async (query: Record<string, string>) => render(await InsightsPage({ searchParams: Promise.resolve(query) }))

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(NOW); h.push.mockClear(); h.load.mockReset(); h.role = 'OWNER' })
afterEach(() => { cleanup(); vi.useRealTimers() })

describe('PeriodPicker', () => {
  const show = () => render(<PeriodPicker period={resolvePeriod({}, '2026-12-23') as Period} today="2026-12-23" />)

  it('opens the ready-made periods with one tap', async () => {
    show()
    expect(screen.getByRole('button', { name: 'This month' })).toHaveProperty('ariaPressed', 'true')
    await userEvent.click(screen.getByRole('button', { name: 'Year to date' }))
    expect(h.push).toHaveBeenCalledWith('/doctor/insights?period=ytd')
  })

  it('opens any month, but not one that has not started', async () => {
    show()
    await userEvent.click(screen.getByRole('button', { name: 'Choose a month' }))
    expect(h.push).not.toHaveBeenCalled()
    await userEvent.selectOptions(screen.getByLabelText('Month'), 'March')
    await userEvent.selectOptions(screen.getByLabelText('Year'), '2025')
    await userEvent.click(screen.getByRole('button', { name: 'Show' }))
    expect(h.push).toHaveBeenCalledWith('/doctor/insights?period=month&month=2025-03')
  })

  it('opens custom dates', async () => {
    show()
    await userEvent.click(screen.getByRole('button', { name: 'Custom dates' }))
    await userEvent.click(screen.getByRole('button', { name: 'Show' }))
    expect(h.push).toHaveBeenCalledWith('/doctor/insights?period=custom&from=2026-12-01&to=2026-12-23')
  })
})

describe('the Insights page', () => {
  it('shows the highlights, linking the most frequent patient', async () => {
    const at = (patientId: string, startTime: string) => ({ patientId, startTime: new Date(startTime), status: 'COMPLETED' })
    h.load.mockImplementation(figures([at('a', '2026-11-03T05:00:00Z'), at('b', '2026-11-03T06:00:00Z'), at('a', '2026-11-04T05:00:00Z')]))
    await page({ period: 'month', month: '2026-11' })
    expect(screen.getByRole('heading', { name: 'November 2026' })).toBeTruthy()
    expect(screen.getByText('Tue, 3 Nov 2026')).toBeTruthy()
    expect(screen.getAllByRole('link', { name: 'Asha' })[0].getAttribute('href')).toBe('/doctor/patients/a')
    expect(screen.getAllByText('₹1,25,000').length).toBeGreaterThan(0)
    expect(screen.getAllByText('HHP').length).toBeGreaterThan(0)
  })

  it('says so when nothing happened', async () => {
    h.load.mockImplementation(figures([]))
    await page({ period: 'month', month: '2026-10' })
    expect(screen.getByText('No visits in October 2026')).toBeTruthy()
  })

  it('explains dates it cannot use, without reading anything', async () => {
    await page({ period: 'custom', from: '2026-11-05', to: '2026-11-01' })
    expect(screen.getByRole('alert').textContent).toMatch(/on or after the first day/)
    expect(h.load).not.toHaveBeenCalled()
  })

  it('sends front-desk staff away before reading anything', async () => {
    h.role = 'STAFF'
    await expect(page({})).rejects.toThrow('redirect /doctor/dashboard')
    expect(h.load).not.toHaveBeenCalled()
  })
})

// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, render, screen, cleanup, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

const h = vi.hoisted(() => ({ path: '/doctor/dashboard', push: vi.fn() }))
vi.mock('next/navigation', () => ({ usePathname: () => h.path, useRouter: () => ({ push: h.push, refresh: vi.fn() }) }))

import DoctorSidebar from '@/components/doctor/DoctorSidebar'
import { activeHref, navGroupsFor } from '@/components/doctor/nav'
import { QuickSearch } from '@/components/doctor/QuickSearch'
import { TabPanel, TabStrip } from '@/components/ui/TabStrip'
import { Toaster, toast } from '@/components/ui/Toaster'
import { useState } from 'react'

beforeEach(() => { h.path = '/doctor/dashboard'; h.push.mockClear(); document.cookie = 'sidebar=; path=/doctor; max-age=0' })
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers() })

const sidebar = (props = {}) => render(<DoctorSidebar clinicName="Asha Clinic" doctorName="Asha" role="OWNER" {...props} />)

describe('the menu', () => {
  it('highlights the page you are on, and Calendar for a visit', () => {
    expect(activeHref('/doctor/patients/p1')).toBe('/doctor/patients')
    expect(activeHref('/doctor/appointments/new')).toBe('/doctor/appointments/new')
    expect(activeHref('/doctor/appointments/a1')).toBe('/doctor/calendar')
    h.path = '/doctor/appointments/a1'
    sidebar()
    expect(screen.getAllByRole('link').filter(l => l.getAttribute('aria-current') === 'page').map(l => l.textContent)).toEqual(['Calendar'])
  })
  it('leaves out what the front desk may not open, and headings with nothing under them', () => {
    expect(navGroupsFor('STAFF').map(g => [g.title, g.items.map(i => i.label)])).toEqual([
      [null, ['Dashboard', 'Calendar', 'Patients']], ['Create', ['New Appointment']], ['Manage', ['Block Schedule']],
    ])
    expect(navGroupsFor('OWNER').flatMap(g => g.items)).toHaveLength(11)
  })
  it('collapses to icons that keep their names, and remembers it', async () => {
    const set = vi.spyOn(document, 'cookie', 'set')
    sidebar()
    const button = screen.getByRole('button', { name: 'Collapse sidebar' })
    expect(button.getAttribute('aria-expanded')).toBe('true')
    await userEvent.click(button)
    expect(screen.getByRole('button', { name: 'Expand sidebar' }).getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByText('Asha Clinic')).toBeNull()
    await userEvent.hover(screen.getByRole('link', { name: 'Patients' }))
    expect(screen.getByText('Patients')).toBeTruthy()
    expect(set.mock.calls[0][0]).toMatch(/^sidebar=collapsed; path=\/doctor;/)
    set.mockRestore()
  })
  it('opens collapsed when that was the last choice', () => {
    sidebar({ defaultCollapsed: true })
    expect(screen.getByRole('button', { name: 'Expand sidebar' })).toBeTruthy()
  })
  it('stays full width in the phone menu', async () => {
    sidebar({ defaultCollapsed: true })
    await userEvent.click(screen.getByRole('button', { name: 'Open menu' }))
    const menu = within(screen.getByRole('dialog', { name: 'Menu' }))
    expect(menu.getByText('Quick Prescription')).toBeTruthy()
    expect(menu.queryByRole('button', { name: /sidebar/ })).toBeNull()
  })
})

describe('quick search', () => {
  const stub = (patients: unknown[]) => {
    const fetch = vi.fn(async (_url: string, _init?: RequestInit) => Response.json({ patients }))
    vi.stubGlobal('fetch', fetch)
    return fetch
  }
  it('opens with Ctrl+K and goes to a page with the keyboard', async () => {
    stub([])
    render(<QuickSearch role="OWNER" />)
    expect(screen.queryByRole('dialog')).toBeNull()
    await userEvent.keyboard('{Control>}k{/Control}')
    expect(screen.getAllByRole('option')).toHaveLength(11)
    await userEvent.keyboard('{ArrowDown}{Enter}')
    expect(h.push).toHaveBeenCalledWith('/doctor/calendar')
    expect(screen.queryByRole('dialog')).toBeNull()
  })
  it('finds a patient, asking the server once the typing stops', async () => {
    const fetch = stub([{ id: 'p1', name: 'Meera Shah', phone: '+919800000001' }])
    render(<QuickSearch role="STAFF" />)
    await userEvent.keyboard('{Control>}k{/Control}')
    await userEvent.type(screen.getByRole('combobox'), 'meera')
    await userEvent.click(await screen.findByRole('option', { name: /Meera Shah/ }))
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(fetch.mock.calls[0][0]).toBe('/api/patients/search?q=meera&limit=6')
    expect(h.push).toHaveBeenCalledWith('/doctor/patients/p1')
  })
  it('says so when the search fails', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 500 })))
    render(<QuickSearch role="OWNER" />)
    await userEvent.keyboard('{Control>}k{/Control}')
    await userEvent.type(screen.getByRole('combobox'), 'zz')
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Could not search patients. Please try again.'))
  })
  it('does not open over another dialog', async () => {
    render(<><div role="dialog" aria-modal="true" aria-label="Edit patient" /><QuickSearch role="OWNER" /></>)
    await userEvent.keyboard('{Control>}k{/Control}')
    expect(screen.queryByRole('combobox')).toBeNull()
  })
})

describe('tabs and messages', () => {
  function Tabs() {
    const [tab, setTab] = useState<'one' | 'two'>('one')
    return (
      <>
        <TabStrip idPrefix="t" label="Sections" value={tab} onChange={setTab} tabs={[{ key: 'one', label: 'One' }, { key: 'two', label: 'Two' }]} />
        <TabPanel idPrefix="t" tab="one" active={tab === 'one'}><input aria-label="Name" /></TabPanel>
        <TabPanel idPrefix="t" tab="two" active={tab === 'two'}>Second</TabPanel>
      </>
    )
  }
  it('moves with the arrow keys and keeps what was typed in a hidden tab', async () => {
    render(<Tabs />)
    await userEvent.type(screen.getByLabelText('Name'), 'Asha')
    await userEvent.click(screen.getByRole('tab', { name: 'One' }))
    await userEvent.keyboard('{ArrowRight}')
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Two', selected: true }))
    expect(screen.getByRole('tabpanel', { name: 'Two' }).textContent).toBe('Second')
    await userEvent.keyboard('{ArrowRight}')
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Asha')
  })
  it('shows a message for a few seconds, and announces it unless the page already does', () => {
    vi.useFakeTimers()
    render(<Toaster />)
    act(() => { toast('Payment recorded'); toast('Sent on WhatsApp', { silent: true }) })
    expect(screen.getByRole('status').textContent).toBe('Payment recorded')
    expect(screen.getByText('Sent on WhatsApp')).toBeTruthy()
    act(() => { vi.advanceTimersByTime(4100) })
    expect(screen.queryByText('Sent on WhatsApp')).toBeNull()
  })
})

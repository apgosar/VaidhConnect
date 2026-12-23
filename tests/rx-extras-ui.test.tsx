// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { useState } from 'react'
import { render, screen, cleanup, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PrescriptionFields } from '@/components/doctor/PrescriptionFields'
import { RxFieldsSection } from '@/components/doctor/settings/RxFieldsSection'
import { emptyRx, type RxContent } from '@/lib/rxContent'
import type { RxSettings } from '@/lib/rxSettings'

let rx: RxContent
function Form({ initial, remote }: { initial?: Partial<RxContent>; remote?: boolean }) {
  const [value, setValue] = useState<RxContent>({ ...emptyRx(), ...initial }); rx = value
  return <PrescriptionFields remote={remote} value={value} onChange={p => setValue(v => ({ ...v, ...p }))} baseDate="2026-11-05" />
}
const stub = (rxSettings?: object) => vi.stubGlobal('fetch', vi.fn(async (url: string) =>
  Response.json(url.endsWith('/complaints') ? { complaints: [{ text: 'Cough', uses: 3 }, { text: 'Cold', uses: 1 }] } : { doctor: { rxSettings } })))
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

const OFF = { vitals: false, history: false, investigationsDone: false, consultationType: false, consultationTypes: ['At clinic'] }

describe('optional prescription fields', () => {
  const open = async (user: ReturnType<typeof userEvent.setup>, name: RegExp) => user.click(await screen.findByRole('button', { name }))
  it('starts with history, vitals and investigations done closed, in that order between the complaint and examination', async () => {
    stub(); const user = userEvent.setup(); render(<Form initial={{ history: 'Asthma' }} />)
    const rows = [await screen.findByRole('button', { name: /^History/ }), screen.getByRole('button', { name: /^Vitals/ }), screen.getByRole('button', { name: /^Investigations done/ })]
    expect(rows.map(r => r.getAttribute('aria-expanded'))).toEqual(['false', 'false', 'false'])
    expect(rows[0].textContent).toContain('Asthma') // filled in, so it shows while closed
    expect(screen.getByLabelText(/^BP/).closest('[hidden]')).toBeTruthy()
    const order = [screen.getByLabelText('Chief complaint'), ...rows, screen.getByLabelText(/On examination/), screen.getByLabelText('Diagnosis')]
    order.slice(1).forEach((el, i) => expect(order[i].compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy())
    await user.click(rows[1])
    expect(screen.getByLabelText(/^BP/).closest('[hidden]')).toBeNull(); expect(rows[0].getAttribute('aria-expanded')).toBe('false')
  })
  it('shows and fills them all', async () => {
    stub(); const user = userEvent.setup(); render(<Form />)
    await open(user, /^History/); await open(user, /^Vitals/); await open(user, /^Investigations done/)
    await user.type(await screen.findByLabelText(/^BP/), '120/80')
    await user.type(screen.getByLabelText('History details'), 'Asthma')
    await user.type(screen.getByLabelText(/^Investigations done, with/), 'Hb 11')
    for (const l of [/^Pulse/, /^SpO2/, /^RR/, /^Temperature/]) expect(screen.getByLabelText(l)).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'At clinic' }))
    await user.click(screen.getByRole('button', { name: 'Home visit' }))
    expect(rx).toMatchObject({ history: 'Asthma', investigationsDone: 'Hb 11', consultationType: 'Home visit', vitals: { bp: '120/80' } })
    await user.click(screen.getByRole('button', { name: 'Home visit' }))
    expect(rx.consultationType).toBe('')
  })
  it('hides what the clinic turned off, unless this prescription already has it', async () => {
    stub(OFF); render(<Form initial={{ history: 'Asthma' }} />)
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2)); await new Promise(r => setTimeout(r, 20))
    expect(screen.queryByText('Vitals')).toBeNull(); expect(screen.queryByText('Consultation type')).toBeNull(); expect(screen.queryByText('Investigations done')).toBeNull()
    expect(screen.getByRole('button', { name: /^History/ })).toBeTruthy()
  })
  it('starts a phone or video consultation as a teleconsultation, which can be changed or cleared', async () => {
    stub(); const user = userEvent.setup(); render(<Form remote />)
    await waitFor(() => expect(rx.consultationType).toBe('Teleconsultation'))
    await user.click(screen.getByRole('button', { name: 'Home visit' })); expect(rx.consultationType).toBe('Home visit')
    await user.click(screen.getByRole('button', { name: 'Home visit' })); expect(rx.consultationType).toBe('')
  })
  it.each([
    ['uses the clinic\'s own wording', { consultationTypes: ['Clinic', 'Video call'] }, true, 'Video call'],
    ['chooses nothing when no option fits', { consultationTypes: ['Clinic', 'Camp'] }, true, ''],
    ['chooses nothing when the field is off', { consultationType: false }, true, ''],
    ['chooses nothing on a clinic visit', {}, false, ''],
  ])('%s', async (_n, settings, remote, expected) => {
    stub(settings); render(<Form remote={remote} />)
    await screen.findByRole('button', { name: /^Vitals/ }); await new Promise(r => setTimeout(r, 20))
    expect(rx.consultationType).toBe(expected)
  })
  it('suggests past complaints for each one typed', async () => {
    stub(); const user = userEvent.setup(); render(<Form />)
    const box = screen.getByLabelText('Chief complaint')
    await user.type(box, 'Fever, cou')
    await user.click(await screen.findByRole('option', { name: 'Cough' }))
    expect(rx.chiefComplaint).toBe('Fever, Cough')
    await user.type(box, ', col'); await screen.findByRole('option', { name: 'Cold' })
    await user.keyboard('{ArrowDown}{Enter}')
    expect(rx.chiefComplaint).toBe('Fever, Cough, Cold')
  })
  it('lists past prescriptions for the complaint, fills in the one chosen, and can undo it', async () => {
    const past = { complaint: 'Fever', lastUsedMs: Date.UTC(2026, 10, 2, 6), uses: 2, diagnosis: 'Viral fever', medicines: [{ name: 'Crocin', dosage: '1 tab', frequency: '1-0-1', duration: '3 days' }], investigations: 'CBC', advice: ['Rest'], adviceOther: '' }
    vi.stubGlobal('fetch', vi.fn(async (url: string) => Response.json(url.endsWith('/complaints') ? { complaints: [{ text: 'Fever', uses: 2 }], prescriptions: [past] } : { doctor: {} })))
    const user = userEvent.setup(); render(<Form initial={{ notes: 'keep' }} />)
    await user.type(screen.getByLabelText('Chief complaint'), 'fev')
    expect(screen.getByRole('option', { name: 'Fever' })).toBeTruthy()
    const option = await screen.findByRole('option', { name: /Viral fever/ })
    for (const t of ['Used 2 times', 'Crocin (1 tab, 1-0-1, 3 days)', 'CBC', 'Rest']) expect(option.textContent).toContain(t)
    await user.click(option)
    expect(rx).toMatchObject({ chiefComplaint: 'Fever', diagnosis: 'Viral fever', medicines: past.medicines, investigations: 'CBC', advice: ['Rest'], notes: 'keep' })
    expect(screen.getByText(/Check the medicines and doses/)).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Undo' }))
    expect(rx).toMatchObject({ chiefComplaint: 'Fever', diagnosis: '', investigations: '', advice: [] }); expect(rx.medicines[0].name).toBe('')
  })
  it('offers dosage, frequency and generic name for a medicine', async () => {
    stub(); const user = userEvent.setup(); render(<Form />)
    await user.type(screen.getByLabelText('Generic name'), 'Paracetamol')
    await user.click(screen.getByRole('button', { name: '½ tab' })); await user.click(screen.getByRole('button', { name: '0-0-1' }))
    expect(rx.medicines[0]).toMatchObject({ genericName: 'Paracetamol', dosage: '½ tab', frequency: '0-0-1' })
    for (const n of ['1 tab', '5 mL', '10 mL', '20 mL', '1-0-0', '1-0-1', '1-1-1']) expect(screen.getByRole('button', { name: n })).toBeTruthy()
  })
})

it('settings switch fields off and edit the consultation types', async () => {
  let v: RxSettings | undefined
  function S() { const [s, set] = useState<RxSettings>(); v = s; return <RxFieldsSection value={s} onChange={set} /> }
  const user = userEvent.setup(); render(<S />)
  await user.click(screen.getByRole('switch', { name: /Vitals/ }))
  await user.type(screen.getByLabelText('Add consultation type'), 'Camp{Enter}')
  await user.click(screen.getByRole('button', { name: 'Remove consultation type: At clinic' }))
  expect(v).toMatchObject({ vitals: false, history: true, consultationTypes: ['Teleconsultation', 'Home visit', 'Camp'] })
  await user.click(screen.getByRole('switch', { name: /Consultation Type/ }))
  expect(screen.queryByLabelText('Add consultation type')).toBeNull()
})

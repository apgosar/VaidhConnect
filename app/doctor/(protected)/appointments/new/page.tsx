'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { CheckCircle2, Clock, Minus, Moon, Plus } from 'lucide-react'
import { addDaysYmd, describeYmd, formatSlotLabelInTz, zonedToUtc } from '@/lib/time'
import { MAX_SLOTS_PER_VISIT } from '@/lib/slots'
import { ageDobAsDob } from '@/components/ui/AgeDobFields'
import { PatientEntryFields, usePatientEntry } from '@/components/doctor/PatientEntry'
import { PlanField } from '@/components/doctor/PlanField'
import { VisitTypeChoice } from '@/components/doctor/VisitType'
import { useRxOptions } from '@/components/doctor/useRxOptions'
import { bookingVisitType } from '@/lib/rxSettings'
import { DoctorPageHeader } from '@/components/doctor/DoctorPageHeader'
import { SkeletonForm } from '@/components/ui/Skeleton'
import { LoadingBlock } from '@/components/ui/Spinner'

interface Slot { start: string; end: string; label: string }

export default function NewAppointmentPage() {
  const [config, setConfig] = useState<{ today: string; timezone: string; enableChiefComplaint: boolean } | null>(null)
  const entry = usePatientEntry(config?.today ?? new Date().toISOString().slice(0, 10))
  const [date, setDate] = useState('')
  const [slots, setSlots] = useState<Slot[]>([])
  const [loadingSlots, setLoadingSlots] = useState(false)
  const [openSlot, setOpenSlot] = useState<Slot | null>(null)
  // Staff can also book outside the clinic's hours: any time they type, one slot long to begin with.
  const [afterHours, setAfterHours] = useState(false)
  const [time, setTime] = useState('')
  const [slotMins, setSlotMins] = useState(0)
  // How many slots long the visit is. One is the usual; staff can lengthen it a slot at a time.
  const [count, setCount] = useState(1)
  const [complaint, setComplaint] = useState('')
  // At the clinic unless staff say otherwise; never needed to book.
  const { settings } = useRxOptions()
  const [chosenType, setChosenType] = useState('')
  const visitType = chosenType || (settings && bookingVisitType(settings)) || ''
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [booked, setBooked] = useState<{ label: string; name: string; minutes: number } | null>(null)

  useEffect(() => {
    fetch('/api/public/config').then(r => r.json()).then(d => {
      setConfig(d.config)
      setDate(d.config.today)
    })
  }, [])

  const loadSlots = (d: string) => {
    setLoadingSlots(true); setOpenSlot(null); setCount(1)
    return fetch(`/api/appointments?mode=slots&date=${d}`)
      .then(r => r.json())
      .then(r => { setSlots(r.slots ?? []); setSlotMins(r.slotDurationMins ?? 0) })
      .finally(() => setLoadingSlots(false))
  }

  useEffect(() => { if (date) loadSlots(date) }, [date])

  const dates = config ? Array.from({ length: 14 }, (_, i) => addDaysYmd(config.today, i)) : []

  let slot = openSlot
  if (afterHours) {
    const start = time && slotMins > 0 ? zonedToUtc(date, time, config!.timezone) : null
    slot = start && { start: start.toISOString(), end: new Date(start.getTime() + slotMins * 60_000).toISOString(), label: formatSlotLabelInTz(start, config!.timezone) }
  }

  // Longer visits: each extra slot must be open straight after the chosen one, so the length stops where the free time stops.
  const slotMs = slot ? new Date(slot.end).getTime() - new Date(slot.start).getTime() : 0
  const openAt = new Set(slots.map(s => s.start))
  let maxCount = afterHours ? MAX_SLOTS_PER_VISIT : 1
  if (slot) while (maxCount < MAX_SLOTS_PER_VISIT && openAt.has(new Date(new Date(slot.start).getTime() + maxCount * slotMs).toISOString())) maxCount++
  const visitEnd = slot ? new Date(new Date(slot.start).getTime() + count * slotMs) : null
  const minutes = (count * slotMs) / 60_000
  const pickSlot = (s: Slot) => { setOpenSlot(s); setCount(1) }
  const switchHours = () => { setAfterHours(v => !v); setTime(''); setOpenSlot(null); setCount(1); setError('') }

  const canBook = !!slot && !entry.problem

  const book = async () => {
    if (!slot) return
    setSaving(true); setError('')
    const body: Record<string, unknown> = {
      startTime: slot.start, endTime: visitEnd!.toISOString(), chiefComplaint: complaint || undefined, consultationType: chosenType || undefined, afterHours: afterHours || undefined,
      // Sent only when it was set or changed here; the server keeps it on the patient for next time.
      ...(entry.planId !== (entry.chosen?.plan?.id ?? '') ? { planId: entry.planId || null } : {}),
      ...(entry.chosen
        ? { patientId: entry.chosen.id }
        : { patient: { name: entry.name.trim(), phone: entry.phone, ...ageDobAsDob(entry.ageDob, config!.today), gender: entry.gender || undefined } }),
    }
    const res = await fetch('/api/appointments', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    const data = await res.json()
    setSaving(false)
    if (!res.ok) {
      setError(data.error ?? 'Could not book this appointment')
      if (res.status === 409 && !afterHours) loadSlots(date) // someone took it — show what is still open
      return
    }
    setBooked({ label: `${describeYmd(date).weekdayLong}, ${describeYmd(date).day} ${describeYmd(date).monthShort} at ${slot.label}`, name: entry.chosen?.name ?? entry.name.trim(), minutes })
  }

  const reset = () => {
    setBooked(null); entry.reset(); setCount(1); setComplaint(''); setChosenType(''); setOpenSlot(null); setAfterHours(false); setTime(''); setError('')
    if (config) setDate(config.today)
  }

  if (!config) return <SkeletonForm className="max-w-3xl" />

  if (booked) {
    return (
      <div className="max-w-lg mx-auto card p-8 text-center space-y-4 animate-fade-in">
        <CheckCircle2 size={44} className="mx-auto" style={{ color: 'var(--color-pine)' }} />
        <h1 className="text-xl font-bold" style={{ fontFamily: 'var(--font-display)' }}>Appointment booked</h1>
        <p className="text-sm" style={{ color: 'var(--color-charcoal-mid)' }}>
          <strong>{booked.name}</strong> · {booked.label}{booked.minutes > 0 ? ` · ${booked.minutes} min` : ''}
        </p>
        <p className="text-xs" style={{ color: 'var(--color-sage)' }}>A WhatsApp confirmation has been sent to the patient.</p>
        <div className="flex gap-3 justify-center pt-2">
          <button className="btn btn-primary" onClick={reset}>Book another</button>
          <Link href="/doctor/calendar" className="btn btn-outline">View calendar</Link>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6 max-w-3xl animate-fade-in">
      <DoctorPageHeader title="New Appointment" />

      {/* 1. Patient */}
      <section className="card p-5 space-y-4" aria-labelledby="appt-patient">
        <h2 id="appt-patient" className="font-semibold">1. Patient</h2>
        <PatientEntryFields entry={entry} idPrefix="appt" numberHint="A WhatsApp confirmation is sent to this number." />
        <PlanField value={entry.planId} onChange={entry.setPlanId} hint="Remembered for this patient's next visits." />
      </section>

      {/* 2. When */}
      <section className="card p-5 space-y-4">
        <h2 className="font-semibold">2. Date &amp; time</h2>
        <div className="flex gap-2 overflow-x-auto pb-1">
          {dates.map(d => {
            const p = describeYmd(d), sel = d === date
            return (
              <button key={d} onClick={() => setDate(d)} className="shrink-0 w-14 h-16 rounded-lg flex flex-col items-center justify-center text-sm"
                style={{ background: sel ? 'var(--color-forest)' : 'transparent', color: sel ? 'white' : 'var(--color-charcoal-mid)', border: `1.5px solid ${sel ? 'var(--color-forest)' : 'var(--color-sage-border)'}` }}>
                <span className="text-xs opacity-80">{p.weekdayShort}</span><span className="text-lg font-bold">{p.day}</span>
              </button>
            )
          })}
        </div>
        {afterHours ? (
          <div className="form-group">
            <label htmlFor="appt-time" className="form-label">Time</label>
            <input id="appt-time" type="time" className="form-input" style={{ maxWidth: '12rem' }} value={time} onChange={e => { setTime(e.target.value); setCount(1) }} aria-describedby="appt-time-hint" />
            <p id="appt-time-hint" className="text-xs mt-1" style={{ color: 'var(--color-sage)' }}>Any time outside clinic hours, including breaks and closed days. Blocked time and times already booked cannot be used.</p>
          </div>
        ) : loadingSlots ? <LoadingBlock className="py-6" label="Loading times" />
          : slots.length === 0 ? <p className="text-sm flex items-center gap-2" style={{ color: 'var(--color-sage)' }}><Clock size={15} /> No open slots on this day.</p>
          : (
            <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
              {slots.map(s => (
                <button key={s.start} onClick={() => pickSlot(s)} className="py-2 rounded-lg text-sm font-medium"
                  style={{ background: slot?.start === s.start ? 'var(--color-forest)' : 'transparent', color: slot?.start === s.start ? 'white' : 'var(--color-charcoal-mid)', border: `1.5px solid ${slot?.start === s.start ? 'var(--color-forest)' : 'var(--color-sage-border)'}` }}>
                  {s.label}
                </button>
              ))}
            </div>
          )}

        <button type="button" className="btn btn-outline btn-sm" onClick={switchHours}>
          {afterHours ? <><Clock size={14} aria-hidden="true" /> Back to clinic hours</> : <><Moon size={14} aria-hidden="true" /> Book after hours</>}
        </button>

        {slot && visitEnd && (
          <div className="rounded-lg p-3 flex flex-wrap items-center justify-between gap-3" style={{ background: 'var(--color-primary-bg)' }} role="group" aria-label="Appointment length">
            <div>
              <p className="text-sm font-medium" style={{ color: 'var(--color-charcoal)' }}>Appointment length</p>
              <p className="text-xs" style={{ color: 'var(--color-sage)' }} aria-live="polite">{slot.label} to {formatSlotLabelInTz(visitEnd, config.timezone)}</p>
            </div>
            <div className="flex items-center gap-2">
              <button type="button" className="btn btn-outline" style={{ width: 44, height: 44, padding: 0 }} onClick={() => setCount(c => Math.max(1, c - 1))} disabled={count <= 1} aria-label="Shorter by one slot">
                <Minus size={16} aria-hidden="true" />
              </button>
              <span className="min-w-[4.5rem] text-center font-semibold font-tabular" data-testid="visit-minutes">{minutes} min</span>
              <button type="button" className="btn btn-outline" style={{ width: 44, height: 44, padding: 0 }} onClick={() => setCount(c => Math.min(maxCount, c + 1))} disabled={count >= maxCount} aria-label="Longer by one slot">
                <Plus size={16} aria-hidden="true" />
              </button>
            </div>
            {count >= maxCount && maxCount < MAX_SLOTS_PER_VISIT && <p className="w-full text-xs" style={{ color: 'var(--color-sage)' }}>The next slot is not free, so this is as long as it can be here.</p>}
          </div>
        )}
      </section>

      {settings?.consultationType && (
        <section className="card p-5 space-y-2" aria-labelledby="appt-type">
          <h2 id="appt-type" className="font-semibold">3. Visit type <span className="text-xs font-normal" style={{ color: 'var(--color-sage)' }}>(optional)</span></h2>
          <VisitTypeChoice options={settings.consultationTypes} value={visitType} onChange={setChosenType} labelledBy="appt-type" />
        </section>
      )}

      {config.enableChiefComplaint && (
        <section className="card p-5 space-y-2">
          <h2 className="font-semibold">{settings?.consultationType ? 4 : 3}. Reason for visit <span className="text-xs font-normal" style={{ color: 'var(--color-sage)' }}>(optional)</span></h2>
          <textarea aria-label="Reason for visit" className="form-textarea" rows={2} maxLength={500} value={complaint} onChange={e => setComplaint(e.target.value)} />
        </section>
      )}

      {error && <p className="form-error" role="alert">{error}</p>}
      <button className="btn btn-primary btn-lg w-full" disabled={!canBook || saving} onClick={book}>
        {saving ? 'Booking…' : 'Book appointment'}
      </button>
    </div>
  )
}

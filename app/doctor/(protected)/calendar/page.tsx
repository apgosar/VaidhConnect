'use client'

import { isRemoteVisit } from '@/lib/rxSettings'
import { useState, useEffect } from 'react'
import { format, addDays, parseISO, isSameDay, isValid, startOfDay, endOfDay } from 'date-fns'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { ChevronLeft, ChevronRight, Calendar, Plus, Video } from 'lucide-react'
import { ageSex } from '@/lib/gender'
import { ContactButtons } from '@/components/doctor/ContactButtons'
import { WhatsAppWarningBadge } from '@/components/doctor/WhatsAppWarningBadge'
import { planCardStyle } from '@/components/doctor/PlanBadge'
import type { PatientPlan } from '@/lib/patientPlans'
import { formatBlockRangeForDay, isMultiDayBlock, durationLabel } from '@/lib/slots'
import { DoctorPageHeader } from '@/components/doctor/DoctorPageHeader'
import { WeekGrid } from '@/components/doctor/WeekGrid'
import { SkeletonList } from '@/components/ui/Skeleton'
import { LangText } from '@/components/ui/LangText'

interface Appointment {
  id: string
  startTime: string
  endTime: string
  status: string
  visitType?: string; consultationType?: string
  chiefComplaint?: string
  patient: { id: string; name: string; phone: string; dob?: string | null; gender?: string; whatsappUndeliverable?: boolean; plan?: PatientPlan | null }
  prescription?: { id: string } | null
  payment?: { id: string } | null
}

/** "56M" / "60F" beside the patient's name. */
const tagOf = (a: Appointment) => ageSex(a.patient.dob, a.patient.gender, format(new Date(), 'yyyy-MM-dd'))

interface BlockedSlot {
  id: string
  startTime: string
  endTime: string
  reason?: string | null
}

type CalendarView = 'day' | 'week'
const VIEW_KEY = 'calendar.view'
const asView = (v: string | null): CalendarView | null => (v === 'day' || v === 'week' ? v : null)
const dayKey = (d: Date) => format(d, 'yyyy-MM-dd')
/** The date in the address, or today when there is none (or it is not a real date). */
const dateIn = (params: { get(name: string): string | null }) => {
  const date = params.get('date')
  return date && /^\d{4}-\d{2}-\d{2}$/.test(date) && isValid(parseISO(date)) ? date : dayKey(new Date())
}

export default function CalendarPage() {
  // The view and date are part of the address, so Back from a visit returns to what was on screen.
  const params = useSearchParams()
  const startKey = dateIn(params)
  const startDate = parseISO(startKey)
  const [appointments, setAppointments] = useState<Appointment[]>([])
  const [blockedSlots, setBlockedSlots] = useState<BlockedSlot[]>([])
  const [loading, setLoading] = useState(true)
  // With no view in the address: the last one used in this tab, else what fits the screen (a 7-day grid does not
  // fit a phone). Unknown until the screen has been measured, so that a phone does not load a week it will not show.
  const [usualView, setUsualView] = useState<CalendarView | null>(null)
  useEffect(() => {
    let last: CalendarView | null = null
    try { last = asView(sessionStorage.getItem(VIEW_KEY)) } catch { /* private mode */ }
    setUsualView(last ?? (window.matchMedia('(max-width: 767px)').matches ? 'day' : 'week'))
  }, [])
  const chosenView = asView(params.get('view')) ?? usualView
  const view = chosenView ?? 'week'

  const show = (date: string, nextView: CalendarView) => {
    const next = new URLSearchParams({ view: nextView })
    // Today is left out, so a calendar left open overnight moves on to the new day.
    if (date !== dayKey(new Date())) next.set('date', date)
    window.history.replaceState(null, '', `?${next}`)
  }
  // Read from the address, not from this render: the arrows can be pressed faster than the page redraws.
  const shownDate = () => dateIn(new URLSearchParams(window.location.search))
  const chooseView = (v: CalendarView) => {
    try { sessionStorage.setItem(VIEW_KEY, v) } catch { /* private mode */ }
    setUsualView(v)
    show(shownDate(), v)
  }

  const dayCount = view === 'day' ? 1 : 7
  const days = Array.from({ length: dayCount }, (_, i) => addDays(startDate, i))
  const rangeEnd = endOfDay(days[dayCount - 1])
  const showingToday = isSameDay(startDate, startOfDay(new Date()))

  useEffect(() => {
    if (!chosenView) return
    // The arrows can be pressed faster than the replies arrive: only the range on screen may fill the page.
    let current = true
    const from = parseISO(startKey)
    const range = `from=${from.toISOString()}&to=${endOfDay(addDays(from, chosenView === 'day' ? 0 : 6)).toISOString()}`
    const load = async () => {
      setLoading(true)
      try {
        const res = await fetch(`/api/doctor/appointments?${range}`)
        const data = await res.json()
        if (current) setAppointments(data.appointments ?? [])
      } finally {
        if (current) setLoading(false)
      }
    }
    const loadBlocks = async () => {
      try {
        const res = await fetch(`/api/doctor/blocked-slots?${range}`)
        const data = await res.json()
        if (current) setBlockedSlots(data.blocks ?? [])
      } catch {
        // non-critical — appointments still render without blocks
      }
    }
    load()
    loadBlocks()
    return () => { current = false }
  }, [startKey, chosenView])

  // Everything that happened or is booked, past included (only cancelled visits are left out)
  const activeAppointments = appointments.filter(a => a.status !== 'CANCELLED')

  const getApptsForDay = (day: Date) =>
    activeAppointments.filter(a => isSameDay(parseISO(a.startTime), day))

  // Overlap check (not same-day-start) so a block spanning past midnight
  // still shows up on every day it actually covers.
  const getBlocksForDay = (day: Date) => {
    const dayStart = startOfDay(day)
    const dayEnd = endOfDay(day)
    return blockedSlots.filter(b => parseISO(b.startTime) < dayEnd && parseISO(b.endTime) > dayStart)
  }

  const step = (direction: 1 | -1) => show(dayKey(addDays(parseISO(shownDate()), direction * dayCount)), view)
  const stepLabel = view === 'day' ? 'day' : '7 days'

  const handleToday = () => show(dayKey(new Date()), view)

  const dayAppts = getApptsForDay(startDate)
  const dayBlocks = getBlocksForDay(startDate)

  const statusColor = (status: string) => {
    switch (status) {
      case 'BOOKED':    return { background: 'color-mix(in srgb, var(--color-forest) 9%, white)', border: '1px solid color-mix(in srgb, var(--color-forest) 28%, white)', color: 'var(--color-forest)' }
      case 'COMPLETED': return { background: 'var(--color-slate-100)', border: '1px solid var(--color-slate-200)', color: 'var(--color-charcoal-mid)' }
      default:          return { background: 'var(--color-linen-dark)', border: '1px solid var(--color-sage-border)', color: 'var(--color-charcoal)' }
    }
  }

  // Plan patients stand out in their plan's colour; everyone else is coloured by status as before.
  // Only the card's colour shows the plan: a visible tag would cut the name short.
  const planForScreenReader = (a: Appointment) => a.patient.plan && <span className="sr-only">{a.patient.plan.name}</span>
  const cardStyle = (a: Appointment) => (a.patient.plan ? planCardStyle(a.patient.plan) : statusColor(a.status))

  return (
    <div className="space-y-5 animate-fade-in">
      {/* Header */}
      <DoctorPageHeader
        title="Calendar"
        actions={<>
          <div className="flex rounded-lg overflow-hidden" role="group" aria-label="View" style={{ border: '1px solid var(--color-sage-border)' }}>
            {(['day', 'week'] as const).map(v => (
              <button
                key={v}
                type="button"
                onClick={() => chooseView(v)}
                aria-pressed={view === v}
                className="px-3 py-1.5 text-sm font-medium transition-colors"
                style={{ background: view === v ? 'var(--color-forest)' : 'transparent', color: view === v ? 'white' : 'var(--color-sage)' }}
              >
                {v === 'day' ? 'Day' : 'Week'}
              </button>
            ))}
          </div>
          <Link href="/doctor/blocked-slots" className="btn btn-outline btn-sm">
            <Plus size={14} aria-hidden="true" /> Block Time
          </Link>
          <Link href="/doctor/appointments/new" className="btn btn-primary btn-sm">
            <Plus size={14} aria-hidden="true" /> New Appointment
          </Link>
        </>}
      />

      {/* Moves by one day or by seven, depending on the view */}
      <div className="flex items-center justify-between card px-4 py-3">
        <button
          onClick={() => step(-1)}
          className="btn btn-ghost !p-2"
          title={`Previous ${stepLabel}`}
          aria-label={`Previous ${stepLabel}`}
        >
          <ChevronLeft size={18} />
        </button>
        <div className="text-center">
          <p className="font-semibold" style={{ color: 'var(--color-charcoal)' }}>
            {view === 'day' ? format(startDate, 'EEEE, dd MMM yyyy') : `${format(startDate, 'dd MMM')} – ${format(rangeEnd, 'dd MMM yyyy')}`}
          </p>
          <button
            onClick={handleToday}
            disabled={showingToday}
            className={`text-xs mt-0.5 font-medium ${showingToday ? 'opacity-40 cursor-default' : 'hover:underline'}`}
            style={{ color: 'var(--color-link)' }}
          >
            Today
          </button>
        </div>
        <button onClick={() => step(1)} className="btn btn-ghost !p-2" title={`Next ${stepLabel}`} aria-label={`Next ${stepLabel}`}>
          <ChevronRight size={18} />
        </button>
      </div>

      {loading ? (
        <SkeletonList rows={6} label="Loading appointments" />
      ) : view === 'day' ? (
        <div className="space-y-2">
          {(dayAppts.length > 0 || dayBlocks.length > 0) && (
            <p className="flex items-center gap-2">
              {dayAppts.length > 0 && (
                <span
                  className="text-xs px-2 py-0.5 rounded-full"
                  style={{ background: 'var(--color-primary-bg)', color: 'var(--color-forest)' }}
                >
                  {dayAppts.length} visit{dayAppts.length > 1 ? 's' : ''}
                </span>
              )}
              {dayBlocks.length > 0 && (
                <span
                  className="text-xs px-2 py-0.5 rounded-full"
                  style={{ background: 'rgba(181,74,60,0.08)', color: '#9A3D31' }}
                >
                  {dayBlocks.length} blocked
                </span>
              )}
            </p>
          )}
          {dayBlocks.map(block => {
            const blockDates = { startTime: parseISO(block.startTime), endTime: parseISO(block.endTime) }
            const multiDay = isMultiDayBlock(blockDates)
            return (
            <Link
              key={block.id}
              href="/doctor/blocked-slots"
              className="block card-data p-3 hover:shadow-md transition-shadow"
              style={{ background: 'rgba(181,74,60,0.06)', border: '1px solid rgba(181,74,60,0.18)', color: '#9A3D31' }}
            >
              <div className="flex justify-between items-start">
                <div>
                  <p className="font-semibold text-sm">Blocked</p>
                  {block.reason && <p className="text-xs mt-0.5">{block.reason}</p>}
                  {multiDay && (
                    <p className="text-xs mt-0.5">
                      Multi-day: {format(blockDates.startTime, 'dd MMM')} – {format(blockDates.endTime, 'dd MMM')}
                    </p>
                  )}
                </div>
                <p className="text-xs font-medium font-tabular shrink-0 ml-2">
                  {formatBlockRangeForDay(blockDates, startDate)}
                </p>
              </div>
            </Link>
            )
          })}
          {dayAppts.map(appt => (
            // The whole card opens the visit (the name link stretches over it); Call and WhatsApp sit above that link.
            <div
              key={appt.id}
              className="relative block card-data p-3 hover:shadow-md transition-shadow"
              style={cardStyle(appt)}
            >
              <div className="flex justify-between items-start">
                <div>
                  <p className="font-semibold text-sm flex items-center gap-1.5 flex-wrap">
                    <Link href={`/doctor/appointments/${appt.id}`} className="after:absolute after:inset-0"><LangText>{appt.patient.name}</LangText></Link>
                    {tagOf(appt) && <span className="font-normal">{tagOf(appt)}</span>}
                    {isRemoteVisit(appt) && (
                      <span
                        className="inline-flex items-center text-brand"
                        title="Phone / video consultation"
                        role="img"
                        aria-label="Phone / video consultation"
                      >
                        <Video size={14} aria-hidden="true" />
                      </span>
                    )}
                    {planForScreenReader(appt)}
                    {appt.patient.whatsappUndeliverable && <WhatsAppWarningBadge variant="compact" />}
                  </p>
                  <ContactButtons phone={appt.patient.phone} name={appt.patient.name} className="relative z-10 mt-1.5" />
                  {appt.chiefComplaint && <p className="text-xs mt-0.5">{appt.chiefComplaint}</p>}
                </div>
                <div className="text-right text-xs shrink-0 ml-2">
                  <p className="font-medium font-tabular">{format(parseISO(appt.startTime), 'hh:mm a')}</p>
                  {durationLabel(appt.startTime, appt.endTime) && <p className="font-tabular">{durationLabel(appt.startTime, appt.endTime)}</p>}
                  <div className="flex gap-1 justify-end mt-1">
                    {appt.prescription && <span className="badge badge-green" style={{ fontSize: 12 }}>Rx</span>}
                    {appt.payment && <span className="badge badge-blue" style={{ fontSize: 12 }}>Paid</span>}
                  </div>
                </div>
              </div>
            </div>
          ))}
          {dayAppts.length === 0 && dayBlocks.length === 0 && (
            <div className="text-center py-12">
              <Calendar size={40} className="mx-auto mb-2" style={{ color: 'var(--color-sage-light)' }} aria-hidden="true" />
              <p style={{ color: 'var(--color-sage)' }}>No visits on this day</p>
            </div>
          )}
        </div>
      ) : (
        <WeekGrid
          days={days}
          visits={activeAppointments}
          blocks={blockedSlots}
          visitStyle={cardStyle}
          renderVisit={(appt, compact) => {
            const time = format(parseISO(appt.startTime), 'hh:mm a')
            const tag = tagOf(appt)
            const icons = (
              <span className="flex shrink-0 items-center gap-1">
                {planForScreenReader(appt)}
                {appt.patient.whatsappUndeliverable && <WhatsAppWarningBadge variant="compact" />}
                {isRemoteVisit(appt) && <span className="text-brand" title="Phone / video consultation" role="img" aria-label="Phone / video consultation"><Video size={12} aria-hidden="true" /></span>}
              </span>
            )
            return (
              <>
                <span className="flex items-center justify-between gap-1">
                  <span className="min-w-0 truncate"><span className="font-semibold"><LangText>{appt.patient.name}</LangText></span>{tag && ` ${tag}`}{compact && <span className="font-tabular">, {time}</span>}</span>
                  {icons}
                </span>
                {!compact && <span className="block truncate font-tabular">{time}{durationLabel(appt.startTime, appt.endTime) && ` · ${durationLabel(appt.startTime, appt.endTime)}`}</span>}
              </>
            )
          }}
        />
      )}
    </div>
  )
}

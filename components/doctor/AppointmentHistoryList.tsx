'use client'

import Link from 'next/link'
import { Calendar, Copy, FileText, CreditCard, ChevronRight, ExternalLink, PenLine, Video } from 'lucide-react'
import { consultationLabel, isRemoteVisit } from '@/lib/rxSettings'
import type { RxSummaryLine } from '@/lib/rxSummary'
import { formatDate, durationLabel } from '@/lib/slots'

export interface HistoryAppointment {
  id: string
  startTime: string
  endTime?: string | null
  status: string
  visitType?: string | null
  consultationType?: string | null
  chiefComplaint?: string | null
  consultationNotes?: string | null
  prescription?: {
    id: string
    diagnosis?: string | null
    /** The patient got photos of a handwritten prescription; `details` are the doctor's own notes beside it. */
    handwritten?: boolean
    details?: RxSummaryLine[]
  } | null
  payment?: {
    id: string
    amount: number | string
    mode?: string | null
    paidAt?: string | null
  } | null
}

/** The visits that have happened, in the order given. `exceptId`: the one being looked at. */
export function pastVisits(all: HistoryAppointment[], exceptId?: string): HistoryAppointment[] {
  const now = new Date()
  return all.filter(a => a.id !== exceptId && (a.status === 'COMPLETED' || (!!a.startTime && new Date(a.startTime) <= now)))
}

interface AppointmentHistoryListProps {
  appointments: HistoryAppointment[]
  canPrescribe?: boolean
  emptyMessage?: string
  /** Offers "Copy Rx" on visits whose prescription was typed: starts today's prescription from that one. */
  onCopyRx?: (appointment: HistoryAppointment) => void
  /** The visit being copied right now. */
  copyingId?: string | null
  /** Open visits in a new tab, where leaving the page would lose what is being written. */
  newTab?: boolean
}

export default function AppointmentHistoryList({
  appointments,
  canPrescribe = true,
  emptyMessage = 'No past appointments yet',
  onCopyRx,
  copyingId = null,
  newTab = false,
}: AppointmentHistoryListProps) {
  if (appointments.length === 0) {
    return (
      <div className="text-center py-8">
        <Calendar size={32} className="mx-auto mb-2" style={{ color: 'var(--color-sage-light)' }} />
        <p className="text-sm" style={{ color: 'var(--color-sage)' }}>{emptyMessage}</p>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      {appointments.map((appt) => {
        const dur = appt.startTime && appt.endTime ? durationLabel(appt.startTime, appt.endTime) : ''
        return (
          <div
            key={appt.id}
            className="card-data p-4 transition-colors hover:bg-[var(--color-primary-bg)]"
          >
            <div className="flex items-start justify-between gap-3">
              {/* Clickable appointment summary -> opens full appointment page */}
              <Link
                href={`/doctor/appointments/${appt.id}`}
                target={newTab ? '_blank' : undefined}
                className="flex gap-3 flex-1 min-w-0 group"
              >
                <div className="mt-1.5 shrink-0">
                  <div
                    className="w-3 h-3 rounded-full"
                    style={{
                      background:
                        appt.status === 'COMPLETED'
                          ? 'var(--color-pine)'
                          : appt.status === 'CANCELLED'
                          ? '#B54A3C'
                          : 'var(--color-gold-dark)',
                    }}
                  />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p
                      className="font-medium text-sm font-tabular group-hover:underline"
                      style={{ color: 'var(--color-charcoal)' }}
                    >
                      {appt.startTime ? formatDate(appt.startTime) : '—'}
                      {dur && ` · ${dur}`}
                    </p>
                    {isRemoteVisit(appt) && (
                      <span
                        className="inline-flex items-center text-brand"
                        title={consultationLabel(appt)}
                        aria-label={consultationLabel(appt)}
                      >
                        <Video size={14} aria-hidden="true" />
                      </span>
                    )}
                    {appt.consultationType && !isRemoteVisit(appt) && (
                      <span className="text-xs" style={{ color: 'var(--color-sage)' }}>{appt.consultationType}</span>
                    )}
                    <span className={`status-${appt.status.toLowerCase()}`}>
                      {appt.status}
                    </span>
                  </div>

                  {appt.chiefComplaint && (
                    <p className="text-xs mt-1" style={{ color: 'var(--color-charcoal-mid)' }}>
                      <span style={{ color: 'var(--color-sage)' }}>Complaint:</span> {appt.chiefComplaint}
                    </p>
                  )}

                  {appt.prescription?.details?.map(d => (
                    <p key={d.label} className="text-xs mt-1 [overflow-wrap:anywhere]" style={{ color: 'var(--color-charcoal-mid)' }}>
                      <span style={{ color: 'var(--color-sage)' }}>{d.label}:</span> {d.value}
                    </p>
                  ))}

                  {appt.consultationNotes && (
                    <p
                      className="text-xs mt-1.5 whitespace-pre-wrap rounded-md px-2.5 py-1.5"
                      style={{
                        background: 'var(--color-linen)',
                        color: 'var(--color-charcoal-mid)',
                        border: '1px solid var(--color-sage-border)',
                      }}
                    >
                      <span className="font-semibold" style={{ color: 'var(--color-sage)' }}>Notes: </span>
                      {appt.consultationNotes}
                    </p>
                  )}

                  <div className="flex flex-wrap gap-2 mt-2">
                    {appt.prescription?.handwritten && (
                      <span className="badge badge-amber text-xs flex items-center gap-1" style={{ color: 'var(--color-link)' }}>
                        <PenLine size={10} aria-hidden="true" /> Handwritten
                      </span>
                    )}
                    {appt.prescription?.diagnosis && (
                      <span
                        className="badge badge-green text-xs flex items-center gap-1"
                        style={{
                          background: 'var(--color-primary-bg)',
                          color: 'var(--color-forest)',
                          border: 'none',
                        }}
                      >
                        <FileText size={10} /> {appt.prescription.diagnosis}
                      </span>
                    )}
                    {appt.payment && (
                      <span
                        className="badge badge-blue text-xs flex items-center gap-1"
                        style={{
                          background: 'var(--color-primary-bg)',
                          color: 'var(--color-forest)',
                          border: 'none',
                        }}
                      >
                        <CreditCard size={10} /> ₹{Number(appt.payment.amount).toLocaleString()}
                        {appt.payment.mode ? ` · ${appt.payment.mode}` : ''}
                      </span>
                    )}
                  </div>
                </div>
              </Link>

              {/* Right actions: single-click View Rx PDF in new tab, Copy Rx + arrow */}
              <div className="flex items-center gap-2 shrink-0">
                {canPrescribe && appt.prescription && (
                  <div className="flex flex-col gap-2">
                    <a
                      href={`/api/prescriptions/${appt.prescription.id}/pdf?inline=1`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn btn-outline btn-sm text-xs flex items-center gap-1.5 whitespace-nowrap"
                      title="Open Prescription PDF in a new tab"
                      style={{
                        borderColor: 'var(--color-forest)',
                        color: 'var(--color-forest)',
                      }}
                    >
                      <FileText size={13} aria-hidden="true" />
                      <span>View Rx</span>
                      <ExternalLink size={11} aria-hidden="true" />
                    </a>
                    {onCopyRx && (!!appt.prescription.diagnosis || !!appt.prescription.details?.length) && (
                      <button
                        type="button"
                        onClick={() => onCopyRx(appt)}
                        disabled={copyingId !== null}
                        className="btn btn-outline btn-sm text-xs flex items-center gap-1.5 whitespace-nowrap"
                        title="Use this prescription again in the current visit"
                        aria-label={`Copy Rx from ${appt.startTime ? formatDate(appt.startTime) : 'this visit'}`}
                        style={{
                          borderColor: 'var(--color-forest)',
                          color: 'var(--color-forest)',
                        }}
                      >
                        <Copy size={13} aria-hidden="true" />
                        <span>{copyingId === appt.id ? 'Copying...' : 'Copy Rx'}</span>
                      </button>
                    )}
                  </div>
                )}
                <Link
                  href={`/doctor/appointments/${appt.id}`}
                  target={newTab ? '_blank' : undefined}
                  className="p-1 rounded hover:bg-black/5 transition-colors"
                  aria-label="Open appointment details"
                >
                  <ChevronRight size={16} style={{ color: 'var(--color-sage-light)' }} />
                </Link>
              </div>
            </div>
          </div>
        )
      })}
    </div>
  )
}

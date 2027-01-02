'use client'

import { useState, useEffect, useCallback } from 'react'
import { useParams, useRouter } from 'next/navigation'
import {
  ArrowLeft, FileText, CreditCard,
  CheckCircle2, Edit3, Save, Pill,
  Download, Printer, Pencil, Eye, RefreshCw, History
} from 'lucide-react'
import { DoctorPageHeader } from '@/components/doctor/DoctorPageHeader'
import { toast } from '@/components/ui/Toaster'
import { SkeletonForm } from '@/components/ui/Skeleton'
import { ContactButtons } from '@/components/doctor/ContactButtons'
import { WhatsAppWarningBadge } from '@/components/doctor/WhatsAppWarningBadge'
import AppointmentHistoryList, { type HistoryAppointment } from '@/components/doctor/AppointmentHistoryList'
import { WhatsAppIcon } from '@/components/ui/WhatsAppIcon'
import { Alert } from '@/components/ui/Alert'
import { formatDate, computeAge, durationLabel } from '@/lib/slots'
import { genderLabel } from '@/lib/gender'
import { format, parseISO } from 'date-fns'
import { PrescriptionFields } from '@/components/doctor/PrescriptionFields'
import { SaveShareBar, type ShareState } from '@/components/doctor/SaveShareBar'
import { HandwrittenRx } from '@/components/doctor/HandwrittenRx'
import { PAYMENT_MODES } from '@/lib/constants'
import { bookingVisitType } from '@/lib/rxSettings'
import { useRxOptions } from '@/components/doctor/useRxOptions'
import { VisitTypeChoice, VisitTypeIcon, visitTypeLabel } from '@/components/doctor/VisitType'
import { emptyRx, rxFromStored, rxHasContent, rxSnapshot, rxToPayload, type RxContent } from '@/lib/rxContent'
import { copyFromVisit, undoFill } from '@/lib/pastRx'
import { readFailure, networkFailureText } from '@/lib/clientErrors'
import { LangText } from '@/components/ui/LangText'
import { RescheduleDialog } from '@/components/booking/RescheduleDialog'
import { EditVisitDialog } from '@/components/booking/EditVisitDialog'
import { PlanBadge } from '@/components/doctor/PlanBadge'
import type { PatientPlan } from '@/lib/patientPlans'
import { EditPatientDialog } from '@/components/doctor/EditPatientDialog'

interface Patient {
  id: string; name: string; phone: string; dob: string; gender?: string; medicalHistory?: string; email?: string; dobApproximate?: boolean; whatsappUndeliverable?: boolean; plan?: PatientPlan | null
}
interface Appointment {
  id: string; startTime: string; endTime: string; status: string; visitType?: string; consultationType?: string;
  chiefComplaint?: string; consultationNotes?: string;
  patient: Patient;
  prescription?: { id: string; handwritten?: boolean }
  payment?: { id: string; amount: string; mode: string; paidAt: string; notes?: string; receiptPdfPath?: string }
}

type Tab = 'notes' | 'prescription' | 'payment' | 'history'
const TABS: Tab[] = ['notes', 'prescription', 'payment', 'history']

/**
 * One visit: notes, prescription and payment. `canPrescribe` is the signed-in user's right to write prescriptions
 * (owners and doctors): they open on the Prescription tab; front-desk staff do not see it and open on Payment.
 */
export default function AppointmentView({ canPrescribe }: { canPrescribe: boolean }) {
  const { id } = useParams<{ id: string }>()
  const router = useRouter()
  const [appt, setAppt] = useState<Appointment | null>(null)
  const [loading, setLoading] = useState(true)
  const allowedTabs = TABS.filter(t => canPrescribe || t !== 'prescription')
  const [activeTab, setActiveTab] = useState<Tab>(canPrescribe ? 'prescription' : 'payment')

  // Notes state
  const [notes, setNotes] = useState('')
  const [editingNotes, setEditingNotes] = useState(false)
  const [savingNotes, setSavingNotes] = useState(false)

  // Prescription state: what is in the form, and a snapshot of what is saved to tell when they differ
  const [rx, setRx] = useState<RxContent>(emptyRx)
  const [savedRx, setSavedRx] = useState('')
  const [rxBusy, setRxBusy] = useState<'save' | 'send' | null>(null)
  const [rxProblem, setRxProblem] = useState('')
  // "Copy Rx" from the history: which visit it came from, what it filled in, and what was there before (for Undo).
  const [copied, setCopied] = useState<{ from: string; filled: Partial<RxContent>; before: RxContent } | null>(null)
  const [copyingId, setCopyingId] = useState<string | null>(null)
  // Photos of a handwritten prescription. With any on the visit, the patient gets only the photos.
  const [photoCount, setPhotoCount] = useState(0)
  const [uploads, setUploads] = useState(0)
  const [photoFailed, setPhotoFailed] = useState(false)
  const onUpload = useCallback((event: 'start' | 'done' | 'failed') => {
    setUploads(n => n + (event === 'start' ? 1 : -1))
    setPhotoFailed(event === 'failed')
  }, [])
  // Sending the prescription to the patient on WhatsApp
  const [share, setShare] = useState<ShareState>({ state: 'idle' })
  // "Print on letterhead": the paper in the printer already carries the clinic's letterhead.
  const [onLetterhead, setOnLetterheadState] = useState(false)
  useEffect(() => {
    try { setOnLetterheadState(localStorage.getItem('rx.onLetterhead') === '1') } catch { /* private mode */ }
  }, [])
  const setOnLetterhead = (v: boolean) => {
    setOnLetterheadState(v)
    try { localStorage.setItem('rx.onLetterhead', v ? '1' : '0') } catch { /* private mode */ }
  }

  // Payment state
  const [payAmount, setPayAmount] = useState('')
  const [payMode, setPayMode] = useState('CASH')
  const [payNotes, setPayNotes] = useState('')
  const [savingPay, setSavingPay] = useState(false)
  const [savedPay, setSavedPay] = useState('')

  const [error, setError] = useState('')
  const [editing, setEditing] = useState(false)
  const [rescheduling, setRescheduling] = useState(false)
  const [editingPatient, setEditingPatient] = useState(false)
  // A saved prescription is shown read-only (preview, share again); Edit opens the form on purpose.
  const [rxEditing, setRxEditing] = useState(false)

  // Patient past appointment history
  const [historyAppts, setHistoryAppts] = useState<HistoryAppointment[]>([])
  const [loadingHistory, setLoadingHistory] = useState(false)

  // A link from a list can open straight on the prescription: /doctor/appointments/<id>?tab=prescription
  useEffect(() => {
    const wanted = new URLSearchParams(window.location.search).get('tab')
    if (allowedTabs.includes(wanted as Tab)) setActiveTab(wanted as Tab)
    // runs once, on arrival
  }, [])

  // `quiet` refreshes in place, without replacing the page with a spinner (the form keeps its scroll position).
  const fetchAppt = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true)
    try {
      const res = await fetch(`/api/appointments/${id}`)
      if (!res.ok) { setError('Could not load this appointment.'); return }
      const data = await res.json()
      const a = data.appointment
      setAppt(a)
      setNotes(a?.consultationNotes ?? '')
      // The complaint belongs to the visit (the patient may have given it when booking), so it is there before a prescription exists.
      const stored = rxFromStored(a?.prescription, a?.chiefComplaint, a?.consultationType)
      setRx(stored)
      setSavedRx(a?.prescription ? rxSnapshot(stored) : '')
      if (a?.payment) {
        const pay = a.payment
        setPayAmount(pay.amount?.toString() ?? '')
        setPayMode(pay.mode ?? 'CASH')
        setPayNotes(pay.notes ?? '')
        setSavedPay(JSON.stringify([String(pay.amount ?? ''), pay.mode ?? 'CASH', pay.notes ?? '']))
      }
    } finally {
      setLoading(false)
    }
  }, [id])

  useEffect(() => { fetchAppt() }, [fetchAppt])

  useEffect(() => {
    if (!appt?.patient?.id) return
    let cancelled = false
    setLoadingHistory(true)
    fetch(`/api/doctor/patients/${appt.patient.id}/history`)
      .then(r => r.json())
      .then(data => {
        if (cancelled) return
        const now = new Date()
        const past = ((data.appointments ?? []) as HistoryAppointment[]).filter(a => {
          if (a.id === appt.id) return false
          const start = a.startTime ? new Date(a.startTime) : null
          return a.status === 'COMPLETED' || (start !== null && start <= now)
        })
        setHistoryAppts(past)
      })
      .catch(err => console.error('Failed to fetch patient history:', err))
      .finally(() => {
        if (!cancelled) setLoadingHistory(false)
      })
    return () => { cancelled = true }
  }, [appt?.patient?.id, appt?.id])

  // A write that failed must say so; silently carrying on made it look saved.
  const write = async (url: string, method: string, body: unknown, failure: string) => {
    setError('')
    const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    if (!res.ok) {
      const data = await res.json().catch(() => ({}))
      setError(data.error ?? failure)
      return false
    }
    return true
  }

  const saveNotes = async () => {
    setSavingNotes(true)
    try {
      if (await write(`/api/appointments/${id}`, 'PATCH', { consultationNotes: notes }, 'Could not save the notes.')) {
        setEditingNotes(false)
        toast('Notes saved')
        fetchAppt(true)
      }
    } finally {
      setSavingNotes(false)
    }
  }

  const markCompleted = async () => {
    if (await write(`/api/appointments/${id}`, 'PATCH', { status: 'COMPLETED' }, 'Could not mark this appointment as done.')) {
      toast('Marked as done')
      fetchAppt(true)
    }
  }

  const { settings } = useRxOptions()
  // Only this is changed on screen, so a prescription that is being written is not reloaded.
  const changeVisitType = async (consultationType: string) => {
    setEditing(false)
    if (!await write(`/api/appointments/${id}`, 'PATCH', { consultationType }, 'Could not change the visit type.')) return
    setAppt(prev => prev && { ...prev, consultationType })
    setRx(prev => ({ ...prev, consultationType }))
    toast('Visit type changed')
  }

  const phoneOk = !!appt && /^\+\d{8,15}$/.test(appt.patient.phone)

  /** Starts today's prescription from a past visit's. Nothing is saved or sent until the doctor does it. */
  const copyRx = async (past: HistoryAppointment) => {
    setError(''); setCopyingId(past.id)
    try {
      const res = await fetch(`/api/appointments/${past.id}`)
      if (!res.ok) { setError(await readFailure(res, 'Could not copy that prescription.')); return }
      const { appointment: a } = await res.json()
      // Copying a second visit replaces the first, so the two are never mixed.
      const before = copied ? { ...rx, ...undoFill(rx, copied.filled, copied.before) } : rx
      const filled = copyFromVisit(before, rxFromStored(a?.prescription, a?.chiefComplaint))
      if (Object.keys(filled).length === 0) { setError('That prescription has nothing that can be copied.'); return }
      setRx({ ...before, ...filled })
      setCopied({ from: formatDate(past.startTime), filled, before })
      setRxProblem(''); setShare({ state: 'idle' })
      if (appt?.prescription) setRxEditing(true)
      setActiveTab('prescription')
    } catch {
      setError(networkFailureText())
    } finally {
      setCopyingId(null)
    }
  }

  /** Saves the form. Returns the prescription's id, or null after showing what went wrong. */
  const persist = async (): Promise<string | null> => {
    if (!appt) return null
    if (!rxHasContent(rx) && photoCount === 0) { setRxProblem('Add a medicine, some advice or a diagnosis.'); return null }
    const res = await fetch('/api/prescriptions', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ appointmentId: appt.id, patientId: appt.patient.id, ...rxToPayload(rx) }),
    })
    if (!res.ok) { setRxProblem(await readFailure(res, 'Could not save the prescription.')); return null }
    const body = await res.json()
    // Removed on another device meanwhile: the typed fields were promised to stay private, so do not go on to send them.
    if (photoCount > 0 && body.prescription?.handwritten === false) {
      setPhotoCount(0)
      setRxProblem('The photo is no longer on this visit, so nothing was sent. Add it again.')
      return null
    }
    return body.prescription?.id ?? null
  }

  const submitRx = async (alsoSend: boolean) => {
    if (alsoSend && photoFailed && photoCount === 0) {
      setPhotoFailed(false) // said once; a second tap sends the typed prescription on purpose
      setRxProblem('The photo could not be added, so the patient would get what you typed instead. Add the photo again, or tap Save & share once more to send the typed prescription.')
      return
    }
    setRxProblem(''); setShare({ state: 'idle' }); setRxBusy(alsoSend ? 'send' : 'save')
    try {
      const prescriptionId = await persist()
      if (!prescriptionId) return
      // One tap does both: the doctor never has to confirm a second time.
      if (alsoSend) {
        const res = await fetch(`/api/prescriptions/${prescriptionId}/whatsapp`, { method: 'POST' })
        if (res.ok) { const d = await res.json().catch(() => ({})); setShare({ state: 'sent', message: `Sent to ${d.to ?? appt?.patient.phone}` }); toast('Sent on WhatsApp', { silent: true }) }
        else setShare({ state: 'failed', message: await readFailure(res, 'Could not send on WhatsApp.') })
      }
      await fetchAppt(true)
      setRxEditing(false) // saved: back to the read-only view
      setCopied(null)
      if (!alsoSend) toast('Prescription saved')
    } catch {
      setRxProblem(networkFailureText())
    } finally {
      setRxBusy(null)
    }
  }

  /** Send the saved prescription to the patient on WhatsApp again. */
  const shareAgain = async () => {
    if (!appt?.prescription) return
    setShare({ state: 'sending' })
    try {
      const res = await fetch(`/api/prescriptions/${appt.prescription.id}/whatsapp`, { method: 'POST' })
      if (res.ok) { const d = await res.json().catch(() => ({})); setShare({ state: 'sent', message: `Sent to ${d.to ?? appt.patient.phone}` }); toast('Sent on WhatsApp', { silent: true }) }
      else setShare({ state: 'failed', message: await readFailure(res, 'Could not send on WhatsApp.') })
    } catch {
      setShare({ state: 'failed', message: networkFailureText() })
    }
  }

  const savePayment = async () => {
    if (!appt) return
    setSavingPay(true)
    try {
      const ok = await write('/api/payments', 'POST', {
        appointmentId: appt.id,
        patientId: appt.patient.id,
        amount: parseFloat(payAmount),
        mode: payMode,
        notes: payNotes,
      }, 'Could not save the payment.')
      if (ok) {
        toast(appt.payment ? 'Payment updated' : 'Payment recorded')
        fetchAppt(true)
      }
    } finally {
      setSavingPay(false)
    }
  }

  if (loading) {
    return (
      <SkeletonForm className="max-w-3xl" />
    )
  }

  if (!appt) {
    return <div className="text-center py-20 text-slate-500">Appointment not found</div>
  }

  const age = computeAge(appt.patient.dob)
  const rxDirty = rxSnapshot(rx) !== savedRx
  const payDirty = JSON.stringify([payAmount, payMode, payNotes]) !== savedPay
  const tabs = ([
    { key: 'notes', label: 'Notes', icon: FileText },
    { key: 'prescription', label: 'Prescription', icon: Pill },
    { key: 'payment', label: 'Payment', icon: CreditCard },
    { key: 'history', label: `History${historyAppts.length > 0 ? ` (${historyAppts.length})` : ''}`, icon: History },
  ] as const).filter(t => allowedTabs.includes(t.key))

  return (
    <div className="space-y-5 animate-fade-in max-w-3xl">
      {/* Header */}
      <DoctorPageHeader
        title={<LangText>{appt.patient.name}</LangText>}
        badge={<>
          <PlanBadge plan={appt.patient.plan} />
          <button type="button" onClick={() => setEditingPatient(true)} className="btn btn-ghost btn-sm !p-1.5" aria-label="Edit patient details" title="Edit patient details">
            <Pencil size={16} aria-hidden="true" />
          </button>
        </>}
        subtitle={<>{age} yrs{genderLabel(appt.patient.gender) ? ` · ${genderLabel(appt.patient.gender)}` : ''} · {formatDate(appt.startTime)}{durationLabel(appt.startTime, appt.endTime) && ` · ${durationLabel(appt.startTime, appt.endTime)}`}</>}
        leading={
          <button type="button" onClick={() => router.back()} className="btn btn-ghost !p-2 -ml-2" aria-label="Back">
            <ArrowLeft size={20} aria-hidden="true" />
          </button>
        }
        actions={<>
          <span className="badge badge-blue gap-1"><VisitTypeIcon visit={appt} size={12} decorative />{visitTypeLabel(appt)}</span>
          <span className={`badge ${
            appt.status === 'BOOKED' ? 'badge-blue' :
            appt.status === 'COMPLETED' ? 'badge-green' : 'badge-red'
          }`}>{appt.status}</span>
          {appt.status === 'BOOKED' && (
            <>
              <button onClick={() => setEditing(true)} className="btn btn-outline btn-sm">
                <Pencil size={14} aria-hidden="true" /> Edit
              </button>
              <button onClick={markCompleted} className="btn btn-success btn-sm">
                <CheckCircle2 size={14} aria-hidden="true" /> Done
              </button>
            </>
          )}
        </>}
      >
        <ContactButtons phone={appt.patient.phone} name={appt.patient.name} className="mt-2" />
        {appt.patient.whatsappUndeliverable && <WhatsAppWarningBadge variant="banner" className="mt-2.5" />}
      </DoctorPageHeader>

      {editingPatient && (
        <EditPatientDialog
          open
          today={format(new Date(), 'yyyy-MM-dd')}
          patient={{
            id: appt.patient.id, name: appt.patient.name, phone: appt.patient.phone, email: appt.patient.email, medicalHistory: appt.patient.medicalHistory,
            dob: appt.patient.dob ? new Date(appt.patient.dob).toISOString().slice(0, 10) : undefined,
            dobApproximate: appt.patient.dobApproximate, gender: appt.patient.gender, planId: appt.patient.plan?.id, hasVisits: true,
          }}
          onClose={() => setEditingPatient(false)}
          onSaved={() => fetchAppt(true)}
        />
      )}

      <EditVisitDialog
        open={editing}
        appointmentId={appt.id}
        patientName={appt.patient.name}
        whenText={formatDate(appt.startTime)}
        onClose={() => setEditing(false)}
        onReschedule={() => { setEditing(false); setRescheduling(true) }}
        onCancelled={() => { setEditing(false); toast('Appointment cancelled'); fetchAppt(true) }}
      >
        {/* Until the prescription exists; after that it is one of the prescription's own fields. */}
        {!appt.prescription && settings?.consultationType && (
          <div className="space-y-1.5 pb-2">
            <p id="visit-type" className="text-sm font-medium text-slate-800">Visit type</p>
            <VisitTypeChoice options={settings.consultationTypes} value={appt.consultationType || bookingVisitType(settings) || ''} onChange={changeVisitType} labelledBy="visit-type" />
          </div>
        )}
      </EditVisitDialog>

      {rescheduling && (
        <RescheduleDialog
          open
          appointmentId={appt.id}
          currentLabel={formatDate(appt.startTime)}
          patientName={appt.patient.name}
          onClose={() => setRescheduling(false)}
          onMoved={() => { setRescheduling(false); toast('Appointment moved'); fetchAppt(true) }}
        />
      )}

      {/* Patient Info Card */}
      <div className="card p-4 flex flex-wrap gap-4 text-sm">
        <div><span className="text-slate-500">Chief Complaint:</span> <span className="font-medium">{appt.chiefComplaint ?? '—'}</span></div>
        {appt.patient.medicalHistory && (
          <div className="w-full"><span className="text-slate-500">Medical History:</span> <span className="text-slate-700">{appt.patient.medicalHistory}</span></div>
        )}
      </div>

      {error && (
        <Alert>{error}</Alert>
      )}

      {/* Tabs */}
      <div className="flex border-b border-slate-200 gap-1">
        {tabs.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            onClick={() => setActiveTab(key)}
            className={`flex flex-1 sm:flex-none items-center justify-center gap-1.5 px-2 sm:px-3 py-2.5 text-sm font-medium border-b-2 transition-all -mb-px ${
              activeTab === key
                ? 'border-brand text-brand'
                : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            <Icon size={14} aria-hidden="true" className="hidden sm:block" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* Tab Panels */}
      {activeTab === 'notes' && (
        <div className="card p-5 space-y-4">
          <div className="flex justify-between items-center">
            <h3 className="font-semibold text-slate-800">Consultation Notes</h3>
            {!editingNotes ? (
              <button onClick={() => setEditingNotes(true)} className="btn btn-ghost btn-sm">
                <Edit3 size={14} /> Edit
              </button>
            ) : (
              <button onClick={saveNotes} className="btn btn-primary btn-sm" disabled={savingNotes}>
                <Save size={14} /> {savingNotes ? 'Saving...' : 'Save'}
              </button>
            )}
          </div>
          {editingNotes ? (
            <textarea aria-label="Consultation notes"
              className="form-textarea min-h-[200px]"
              value={notes}
              onChange={e => setNotes(e.target.value)}
              placeholder="Enter consultation notes, findings, diagnosis summary..."
              autoFocus
            />
          ) : (
            <div className="min-h-[100px] text-slate-700 whitespace-pre-wrap">
              {notes || <span className="text-slate-500 italic">No notes yet. Click Edit to add.</span>}
            </div>
          )}
        </div>
      )}

      {activeTab === 'prescription' && (
        <div className="card p-4 sm:p-5 space-y-5">
          <h3 className="font-semibold text-slate-800">Prescription</h3>

          {/* At the top, so a handwritten prescription is one tap away without scrolling past the whole form.
              Once a prescription is saved, only the photos already kept are shown. */}
          <HandwrittenRx appointmentId={appt.id} savedAlready={!!appt.prescription && !rxEditing} onCount={setPhotoCount} onUpload={onUpload} />
          {photoCount > 0 && (!appt.prescription || rxEditing) && (
            <Alert variant="info">The patient gets only the photo. Anything you type below is for your own reference and shows in the patient&apos;s history.</Alert>
          )}

          {appt.prescription && !rxEditing ? (
            // Saved: not editable by default. Preview it, send it again, or choose Edit on purpose.
            <div className="space-y-3">
              <p className="flex items-center gap-2 text-sm font-medium" style={{ color: 'var(--color-success)' }}><CheckCircle2 size={16} aria-hidden="true" /> {appt.prescription.handwritten ? 'Handwritten prescription saved' : 'Prescription saved'}</p>
              {appt.prescription.handwritten && <p className="text-sm text-slate-600">The patient gets only the photo. What you typed stays with the clinic.</p>}
              {share.state === 'sent' && <Alert variant="success">{share.message}. The patient has the prescription on WhatsApp.</Alert>}
              {share.state === 'failed' && <Alert variant="error">{share.message} The prescription is saved. You can try again.</Alert>}
              <div className="flex flex-wrap gap-2">
                <a href={`/api/prescriptions/${appt.prescription.id}/pdf?inline=1${onLetterhead && !appt.prescription.handwritten ? '&mode=preprinted' : ''}`} target="_blank" rel="noopener noreferrer" className="btn btn-outline">
                  <Eye size={16} aria-hidden="true" /> Preview
                </a>
                <a href={`/api/prescriptions/${appt.prescription.id}/pdf${onLetterhead && !appt.prescription.handwritten ? '?mode=preprinted' : ''}`} download className="btn btn-outline">
                  <Download size={16} aria-hidden="true" /> Download
                </a>
                <button type="button" onClick={shareAgain} disabled={!phoneOk || share.state === 'sending'} className="btn disabled:opacity-60" style={{ backgroundColor: '#25D366', color: 'var(--color-on-whatsapp)' }}>
                  <WhatsAppIcon size={16} /> {share.state === 'sending' ? 'Sending...' : 'Share again'}
                </button>
                <button type="button" onClick={() => { setShare({ state: 'idle' }); setRxEditing(true) }} className="btn btn-ghost" aria-label="Edit prescription">
                  <Pencil size={14} aria-hidden="true" /> Edit
                </button>
              </div>
              {!appt.prescription.handwritten && <label className="flex items-start gap-2 text-sm text-slate-600 cursor-pointer select-none">
                <input type="checkbox" className="mt-0.5" checked={onLetterhead} onChange={e => setOnLetterhead(e.target.checked)} />
                <span>
                  Print on letterhead
                  <span className="block text-xs text-slate-500">Tick when the paper already has your letterhead printed on it. It changes what Preview shows.</span>
                </span>
              </label>}
              {!phoneOk && <p className="text-xs text-slate-500">Add a valid mobile number (pencil next to the name) to share on WhatsApp.</p>}
            </div>
          ) : (
            <>
              {appt.prescription && (
                <div className="flex items-center justify-between gap-2 -mt-2">
                  <p className="text-sm text-slate-600">Editing the saved prescription.</p>
                  <button type="button" onClick={() => { setRxEditing(false); setCopied(null); fetchAppt(true) }} className="btn btn-ghost btn-sm" disabled={rxBusy !== null}>Cancel</button>
                </div>
              )}

              {copied && (
                <div role="status" className="flex flex-wrap items-center justify-between gap-x-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
                  <p className="flex-1" style={{ minWidth: '12rem' }}>
                    Copied from the visit on {copied.from}. Vitals, examination, test results and the follow-up date were not copied. Check it before sending.
                  </p>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setRx(prev => ({ ...prev, ...undoFill(prev, copied.filled, copied.before) })); setCopied(null) }}>Undo</button>
                </div>
              )}

              <PrescriptionFields
                value={rx}
                onChange={patch => setRx(prev => ({ ...prev, ...patch }))}
                baseDate={new Date(appt.startTime).toISOString().slice(0, 10)}
                photoOnly={photoCount > 0}
              />

              <SaveShareBar
                bleed
                busy={rxBusy}
                waiting={uploads > 0}
                canShare={phoneOk}
                problem={rxProblem}
                share={share}
                onSaveAndShare={() => submitRx(true)}
                onSave={() => submitRx(false)}
              />
            </>
          )}
        </div>
      )}

      {activeTab === 'payment' && (
        <div className="card p-5 space-y-4">
          <h3 className="font-semibold text-slate-800">Record Payment</h3>

          {appt.payment && (
            <div className="rounded-xl p-4" style={{ background: 'rgba(28, 92, 70, 0.08)', border: '1px solid rgba(28, 92, 70, 0.28)', color: 'var(--color-success)' }}>
              <div className="flex items-center gap-2 font-semibold mb-2">
                <CheckCircle2 size={16} aria-hidden="true" /> Payment Recorded
              </div>
              <div className="text-sm space-y-1">
                <p>Amount: <strong>₹{appt.payment.amount}</strong></p>
                <p>Mode: <strong>{appt.payment.mode}</strong></p>
                <p>Date: <strong>{format(parseISO(appt.payment.paidAt), 'dd MMM yyyy, hh:mm a')}</strong></p>
              </div>
            </div>
          )}

          <div className="form-group">
            <label htmlFor="amount" className="form-label">Amount (₹)</label>
            <input id="amount" type="number" inputMode="decimal" className="form-input" placeholder="500" value={payAmount} onChange={e => setPayAmount(e.target.value)} min="0" step="0.01" />
          </div>

          <div className="form-group">
            <label htmlFor="payment-mode" className="form-label">Payment Mode</label>
            <select id="payment-mode" className="form-select" value={payMode} onChange={e => setPayMode(e.target.value)}>
              {PAYMENT_MODES.map(m => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
          </div>

          <div className="form-group">
            <label htmlFor="notes" className="form-label">Notes (optional)</label>
            <input id="notes" className="form-input" placeholder="Any payment notes..." value={payNotes} onChange={e => setPayNotes(e.target.value)} />
          </div>

          <button onClick={savePayment} className="btn btn-primary w-full" disabled={savingPay || !payAmount}>
            <Save size={16} /> {savingPay ? 'Saving...' : appt.payment ? 'Update Payment' : 'Record Payment'}
          </button>

          {appt.payment && (
            <div className="flex gap-2">
              <DocLink href={`/api/payments/${appt.payment.id}/pdf`} disabled={payDirty} download className="flex-1 justify-center">
                <Download size={16} /> Download receipt
              </DocLink>
              <DocLink href={`/api/payments/${appt.payment.id}/pdf?inline=1`} disabled={payDirty} className="flex-1 justify-center">
                <Printer size={16} /> Print
              </DocLink>
            </div>
          )}
        </div>
      )}

      {activeTab === 'history' && (
        <div className="card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-slate-800">Past Appointments</h3>
            <span className="text-xs text-slate-500">
              {historyAppts.length} past visit{historyAppts.length === 1 ? '' : 's'}
            </span>
          </div>
          {loadingHistory ? (
            <div className="flex items-center justify-center py-10 gap-2 text-slate-500">
              <div className="spinner" />
              <span className="text-sm">Loading history...</span>
            </div>
          ) : (
            <AppointmentHistoryList
              appointments={historyAppts}
              canPrescribe={canPrescribe}
              onCopyRx={canPrescribe ? copyRx : undefined}
              copyingId={copyingId}
              emptyMessage="No past appointments found for this patient."
            />
          )}
        </div>
      )}
    </div>
  )
}

// A PDF link styled as a button. Opens through the server, which builds the file from what is saved.
function DocLink({ href, disabled, download, className = '', children }: {
  href: string; disabled?: boolean; download?: boolean; className?: string; children: React.ReactNode
}) {
  const base = `btn btn-outline btn-sm ${className}`
  if (disabled) return <span className={`${base} opacity-50 cursor-not-allowed`} aria-disabled="true">{children}</span>
  return download
    ? <a href={href} download className={base}>{children}</a>
    : <a href={href} target="_blank" rel="noopener" className={base}>{children}</a>
}

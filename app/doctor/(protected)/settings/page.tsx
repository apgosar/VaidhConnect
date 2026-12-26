'use client'

import { useState, useEffect, useRef } from 'react'
import { Save, Upload, X, Check, Palette, Copy, Building2, CalendarClock, Pill, Globe, KeyRound } from 'lucide-react'
import { SPECIALTIES, DAYS_OF_WEEK, DEFAULT_TIMINGS } from '@/lib/constants'
import type { WeeklyTimings, DayTiming } from '@/lib/constants'
import Image from 'next/image'
import { DoctorPageHeader } from '@/components/doctor/DoctorPageHeader'
import { toast } from '@/components/ui/Toaster'
import { SkeletonForm } from '@/components/ui/Skeleton'
import { TabPanel, TabStrip } from '@/components/ui/TabStrip'
import { Alert } from '@/components/ui/Alert'
import { Switch } from '@/components/ui/Switch'
import { PrintingSection } from '@/components/doctor/settings/PrintingSection'
import { RxFieldsSection } from '@/components/doctor/settings/RxFieldsSection'
import type { RxSettings } from '@/lib/rxSettings'
import { PatientPlansSection } from '@/components/doctor/settings/PatientPlansSection'
import type { PatientPlan } from '@/lib/patientPlans'
import { AdviceSection } from '@/components/doctor/settings/AdviceSection'
import { ClinicPhonesField } from '@/components/doctor/settings/ClinicPhonesField'
import { clinicPhones } from '@/lib/clinicPhones'
import { ImageAdjustDialog } from '@/components/ui/ImageAdjustDialog'
import { ShowcaseSection } from '@/components/doctor/settings/ShowcaseSection'
import { BottomBarSection } from '@/components/doctor/settings/BottomBarSection'
import { ImportPatientsSection } from '@/components/doctor/settings/ImportPatientsSection'
import { VideosSection } from '@/components/doctor/settings/VideosSection'
import { GoogleReviewsSection } from '@/components/doctor/settings/GoogleReviewsSection'
import { PasswordSection } from '@/components/doctor/settings/PasswordSection'
import { failureText, networkFailureText } from '@/lib/clientErrors'
import { DEFAULT_MARGINS, type PrintMargins } from '@/lib/pdf/layout'

interface Doctor {
  name: string; email: string; clinicName: string; logoUrl?: string | null
  address?: string | null; mapsUrl?: string | null; websiteUrl?: string | null; phone?: string | null; phones?: string[]
  whatsappPhone?: string | null
  registrationNumber: string; photoUrl?: string | null;
  youtubeLinks: string[];
  bottomNav?: string[] | null;
  products: { id: string; name: string; price: string; description: string; photoUrl?: string }[];
  pageViews: number;
  specialty: string; practiceDescription?: string | null; themeColor: string; theme?: { primary?: string }; qualifications?: string | null
  slotDurationMins: number; timings: WeeklyTimings
  paymentDetails: { upiId?: string; bankDetails?: string; qrCodeUrl?: string }
  reminderIntervals: number[]
  enableChiefComplaint?: boolean
  enableMedicalHistory?: boolean
  consultationFee?: string | null
  followUpFee?: string | null
  summaryHour?: number
  printSettings?: PrintMargins
  letterheadPath?: string | null
  signaturePath?: string | null
  adviceOptions?: string[]
  rxSettings?: RxSettings
  patientPlans?: PatientPlan[]
  googlePlaceId?: string | null
  showGoogleReviews?: boolean
}

const SETTINGS_TABS = [
  { key: 'clinic', label: 'Clinic', icon: Building2 },
  { key: 'appointments', label: 'Appointments', icon: CalendarClock },
  { key: 'prescriptions', label: 'Prescriptions', icon: Pill },
  { key: 'public', label: 'Public page', icon: Globe },
  { key: 'account', label: 'Account & data', icon: KeyRound },
] as const
type SettingsTab = typeof SETTINGS_TABS[number]['key']

export default function SettingsPage() {
  return <SettingsPageContent />
}

function SettingsPageContent() {
  const [doctor, setDoctor] = useState<Doctor | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [logoPreview, setLogoPreview] = useState<string | null>(null)
  const [logoFile, setLogoFile] = useState<File | null>(null)
  const logoInputRef = useRef<HTMLInputElement>(null)
  const [qrPreview, setQrPreview] = useState<string | null>(null)
  const [qrFile, setQrFile] = useState<File | null>(null)
  const qrInputRef = useRef<HTMLInputElement>(null)
  const [sameAsWhatsapp, setSameAsWhatsapp] = useState(false)
  // Messages that used to be browser pop-ups: they now show on the page where they can be read and announced.
  const [notice, setNotice] = useState<string | null>(null)

  const [tab, setTab] = useState<SettingsTab>('clinic')
  // The section is part of the address, so a refresh or a shared link opens the same one.
  useEffect(() => {
    const wanted = new URLSearchParams(window.location.search).get('section')
    const match = SETTINGS_TABS.find(t => t.key === wanted)
    if (match) setTab(match.key)
  }, [])
  const chooseTab = (key: SettingsTab) => {
    setTab(key)
    window.history.replaceState(null, '', `?section=${key}`)
  }

  const [photoPreview, setPhotoPreview] = useState<string | null>(null)
  const [photoFile, setPhotoFile] = useState<File | null>(null)
  const photoInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    fetch('/api/doctor/profile')
      .then(r => r.json())
      .then(d => {
        setDoctor(d.doctor)
        // Auto-detect if clinic phone matches whatsapp phone on load
        if (d.doctor?.phone && d.doctor?.whatsappPhone && d.doctor.phone === d.doctor.whatsappPhone) {
          setSameAsWhatsapp(true)
        }
        setLoading(false)
      })
  }, [])

  const handleSpecialtyChange = (specialty: string) => {
    const sp = SPECIALTIES.find(s => s.value === specialty)
    setDoctor(prev => prev ? { ...prev, specialty, themeColor: sp?.color ?? prev.themeColor } : prev)
  }

  const handleTimingChange = (day: string, shift: 'morning' | 'evening', field: 'start' | 'end', value: string) => {
    setDoctor(prev => {
      if (!prev) return prev
      const timings = { ...prev.timings } as WeeklyTimings
      const dayTiming = { ...timings[day as keyof WeeklyTimings] } as DayTiming
      dayTiming[shift] = { ...dayTiming[shift], [field]: value } as { start: string; end: string }
      timings[day as keyof WeeklyTimings] = dayTiming
      return { ...prev, timings }
    })
  }

  const handleDayOpenToggle = (day: string) => {
    setDoctor(prev => {
      if (!prev) return prev
      const timings = { ...prev.timings } as WeeklyTimings
      const dayKey = day as keyof WeeklyTimings
      timings[dayKey] = { ...timings[dayKey], open: !timings[dayKey].open }
      return { ...prev, timings }
    })
  }

  // A picked picture is positioned first (drag, zoom, turn); what comes out is a small square, so a big phone photo is fine.
  const [adjusting, setAdjusting] = useState<{ kind: 'logo' | 'photo'; src: string } | null>(null)
  const [logoSource, setLogoSource] = useState<string | null>(null)
  const [photoSource, setPhotoSource] = useState<string | null>(null)
  const pickPicture = (kind: 'logo' | 'photo', e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (!/^image\/(png|jpe?g|webp)$/.test(file.type)) { setNotice('Please choose a PNG, JPG or WebP picture'); return }
    if (file.size > 20 * 1024 * 1024) { setNotice('That picture is too large'); return }
    const src = URL.createObjectURL(file)
    if (kind === 'logo') setLogoSource(src); else setPhotoSource(src)
    setAdjusting({ kind, src })
  }
  const adjustSaved = (kind: 'logo' | 'photo') =>
    setAdjusting({ kind, src: (kind === 'logo' ? logoSource : photoSource) ?? `/api/doctor/profile/image?kind=${kind}&v=${Date.now()}` })
  const applyAdjusted = (file: File) => {
    if (!adjusting) return
    const preview = URL.createObjectURL(file)
    if (adjusting.kind === 'logo') { setLogoFile(file); setLogoPreview(preview) } else { setPhotoFile(file); setPhotoPreview(preview) }
    setAdjusting(null)
  }

  const handleQrChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (file.size > 2 * 1024 * 1024) { setNotice('File must be under 2MB'); return }
    setQrFile(file)
    setQrPreview(URL.createObjectURL(file))
  }


  const copyMondayToWeekdays = () => {
    if (!doctor) return
    const monday = (doctor.timings as WeeklyTimings)['monday']
    if (!monday) return
    const weekdays = ['tuesday', 'wednesday', 'thursday', 'friday'] as const
    setDoctor(prev => {
      if (!prev) return prev
      const timings = { ...prev.timings } as WeeklyTimings
      for (const day of weekdays) {
        timings[day] = { ...monday }
      }
      return { ...prev, timings }
    })
  }

  // Products Handlers
  const handleAddProduct = () => {
    setDoctor((p: any) => {
      if (!p || (p.products || []).length >= 10) return p
      return { ...p, products: [...(p.products || []), { id: Date.now().toString(), name: '', price: '', description: '' }] }
    })
  }
  const handleProductChange = (index: number, field: string, value: string) => {
    setDoctor((p: any) => {
      if (!p) return p
      const prods = [...(p.products || [])]
      prods[index] = { ...prods[index], [field]: value }
      return { ...p, products: prods }
    })
  }
  const handleRemoveProduct = (index: number) => {
    setDoctor((p: any) => p ? { ...p, products: (p.products || []).filter((_: any, i: number) => i !== index) } : p)
  }
  const handleProductPhoto = (index: number, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (file.size > 1024 * 1024) { setNotice('Product photo must be under 1MB'); return }
    const reader = new FileReader()
    reader.onload = (ev) => {
      handleProductChange(index, 'photoUrl', ev.target?.result as string)
    }
    reader.readAsDataURL(file)
  }

  const handleSave = async () => {
    if (!doctor) return
    setSaving(true)
    setNotice(null)
    try {
      let updatedPaymentDetails = { ...doctor.paymentDetails }
      
      // Upload logo if changed
      if (logoFile) {
        const fd = new FormData()
        fd.append('logo', logoFile)
        await fetch('/api/doctor/profile', { method: 'PATCH', body: fd })
      }

      // Upload QR code if changed
      if (qrFile) {
        const fd = new FormData()
        fd.append('qrCode', qrFile)
        const res = await fetch('/api/doctor/profile', { method: 'PATCH', body: fd })
        const data = await res.json()
        // Store the saved QR URL back into doctor state
        if (data.doctor?.qrCodeUrl) {
          updatedPaymentDetails.qrCodeUrl = data.doctor.qrCodeUrl
          setDoctor((p: any) => p ? { ...p, paymentDetails: { ...p.paymentDetails, qrCodeUrl: data.doctor.qrCodeUrl } } : p)
        }
      }

      // Upload Doctor Photo if changed
      if (photoFile) {
        const fd = new FormData()
        fd.append('photo', photoFile)
        const res = await fetch('/api/doctor/profile', { method: 'PATCH', body: fd })
        const data = await res.json()
        if (data.doctor?.photoUrl) {
          setDoctor((p: any) => p ? { ...p, photoUrl: data.doctor.photoUrl } : p)
        }
      }

      const res = await fetch('/api/doctor/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: doctor.name,
          email: doctor.email,
          clinicName: doctor.clinicName,
          address: doctor.address,
          mapsUrl: doctor.mapsUrl,
          websiteUrl: doctor.websiteUrl,
          phone: doctor.phone,
          phones: doctor.phones ?? clinicPhones(doctor),
          whatsappPhone: doctor.whatsappPhone,
          specialty: doctor.specialty,
          practiceDescription: doctor.practiceDescription,
          themeColor: doctor.themeColor,
          qualifications: doctor.qualifications,
          slotDurationMins: doctor.slotDurationMins,
          timings: doctor.timings,
          paymentDetails: updatedPaymentDetails,
          reminderIntervals: doctor.reminderIntervals,
          registrationNumber: doctor.registrationNumber,
          youtubeLinks: doctor.youtubeLinks || [],
          products: doctor.products || [],
          enableChiefComplaint: doctor.enableChiefComplaint ?? true,
          enableMedicalHistory: doctor.enableMedicalHistory ?? true,
          consultationFee: doctor.consultationFee,
          followUpFee: doctor.followUpFee,
          summaryHour: doctor.summaryHour ?? 10,
          printSettings: { ...DEFAULT_MARGINS, ...(doctor.printSettings ?? {}) },
          // Sent only once the doctor has made a list of their own; until then the starter list applies everywhere.
          ...(doctor.adviceOptions ? { adviceOptions: doctor.adviceOptions } : {}),
          ...(doctor.rxSettings ? { rxSettings: doctor.rxSettings } : {}),
          ...(doctor.patientPlans ? { patientPlans: doctor.patientPlans } : {}),
          theme: { primary: doctor.theme?.primary || null },
          googlePlaceId: doctor.googlePlaceId ?? null,
          showGoogleReviews: doctor.showGoogleReviews ?? true,
        }),
      })

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        setNotice(failureText(errData, 'Failed to save settings'));
        return;
      }

      setSaved(true)
      toast('Settings saved')
      setTimeout(() => setSaved(false), 2500)
    } catch (e: any) {
      setNotice(networkFailureText());
    } finally {
      setSaving(false)
    }
  }

  if (loading) return <SkeletonForm className="max-w-3xl" />
  if (!doctor) return null

  return (
    <div className="space-y-6 max-w-3xl animate-fade-in">
      <DoctorPageHeader title="Settings" subtitle="Save applies to every section, not only the one you are looking at." />
      <TabStrip idPrefix="settings" label="Settings sections" tabs={SETTINGS_TABS} value={tab} onChange={chooseTab} />

      <TabPanel idPrefix="settings" tab="clinic" active={tab === 'clinic'} className="space-y-6">
      {/* Clinic Branding */}
      <div className="card p-6 space-y-5">
        <h2 className="font-semibold text-slate-800 border-b border-slate-100 pb-3">Clinic Branding</h2>

        <ImageAdjustDialog
          src={adjusting?.src ?? null} mode={adjusting?.kind === 'logo' ? 'fit' : 'fill'} round={adjusting?.kind === 'photo'}
          title={adjusting?.kind === 'logo' ? 'Adjust the clinic logo' : 'Adjust the doctor photo'}
          onCancel={() => setAdjusting(null)} onApply={applyAdjusted}
        />

        {/* Logo and Photo Uploads */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-8">
          <div className="form-group">
            <span className="form-label block">Clinic Logo</span>
            <div className="flex items-center gap-4">
              <div className="w-20 h-20 rounded-xl border-2 border-dashed border-slate-200 flex items-center justify-center overflow-hidden bg-slate-50">
                {(logoPreview || doctor.logoUrl) ? (
                  <Image src={logoPreview ?? doctor.logoUrl!} alt="Logo" width={80} height={80} className="w-full h-full object-contain" />
                ) : (
                  <Upload size={24} className="text-slate-300" />
                )}
              </div>
              <div className="space-y-2">
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => logoInputRef.current?.click()} className="btn btn-outline btn-sm">
                    <Upload size={14} /> {(logoPreview || doctor.logoUrl) ? 'Change' : 'Upload Logo'}
                  </button>
                  {(logoPreview || doctor.logoUrl) && <button type="button" onClick={() => adjustSaved('logo')} className="btn btn-outline btn-sm">Adjust</button>}
                </div>
                <p className="text-xs text-slate-500">Move, zoom or turn it before saving</p>
              </div>
              <input ref={logoInputRef} type="file" accept="image/*" className="hidden" onChange={e => pickPicture('logo', e)} />
            </div>
          </div>

          <div className="form-group">
            <span className="form-label block">Doctor Photo (vCard Profile)</span>
            <div className="flex items-center gap-4">
              <div className="w-20 h-20 rounded-full border-2 border-dashed border-slate-200 flex items-center justify-center overflow-hidden bg-slate-50">
                {(photoPreview || doctor.photoUrl) ? (
                  <Image src={photoPreview ?? doctor.photoUrl!} alt="Photo" width={80} height={80} className="w-full h-full object-cover" />
                ) : (
                  <Upload size={24} className="text-slate-300" />
                )}
              </div>
              <div className="space-y-2">
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => photoInputRef.current?.click()} className="btn btn-outline btn-sm">
                    <Upload size={14} /> {(photoPreview || doctor.photoUrl) ? 'Change' : 'Upload Photo'}
                  </button>
                  {(photoPreview || doctor.photoUrl) && <button type="button" onClick={() => adjustSaved('photo')} className="btn btn-outline btn-sm">Adjust</button>}
                </div>
                <p className="text-xs text-slate-500">Move, zoom or turn it before saving</p>
              </div>
              <input ref={photoInputRef} type="file" accept="image/*" className="hidden" onChange={e => pickPicture('photo', e)} />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="form-group">
            <label htmlFor="doctor-name" className="form-label">Doctor Name</label>
            <input id="doctor-name" className="form-input" value={doctor.name} onChange={e => setDoctor((p: any) => p ? { ...p, name: e.target.value } : p)} />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="registrationNumber">Registration Number</label>
            <input
              id="registrationNumber"
              type="text"
              className="form-input"
              value={doctor.registrationNumber || ''}
              onChange={e => setDoctor(p => p ? { ...p, registrationNumber: e.target.value } : p)}
              placeholder="e.g. MMC-12345"
            />
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="consultationFee">Consultation Fee</label>
            <input
              id="consultationFee"
              type="text"
              className="form-input"
              value={doctor.consultationFee || ''}
              onChange={e => setDoctor(p => p ? { ...p, consultationFee: e.target.value } : p)}
              placeholder="e.g. ₹500"
            />
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="followUpFee">Follow-up Fee</label>
            <input
              id="followUpFee"
              type="text"
              className="form-input"
              value={doctor.followUpFee || ''}
              onChange={e => setDoctor(p => p ? { ...p, followUpFee: e.target.value } : p)}
              placeholder="e.g. ₹300"
            />
          </div>

          <div className="form-group">
            <label htmlFor="qualifications-degrees" className="form-label">Qualifications / Degrees</label>
            <input id="qualifications-degrees" className="form-input" placeholder="e.g. MBBS, MD (Cardiology)" value={doctor.qualifications ?? ''} onChange={e => setDoctor((p: any) => p ? { ...p, qualifications: e.target.value } : p)} />
          </div>
          <div className="form-group">
            <label htmlFor="practice-description" className="form-label">Practice Description (Optional)</label>
            <input id="practice-description" className="form-input" placeholder="e.g. Ayurveda Consultant, Orthopaedic Surgeon" value={doctor.practiceDescription ?? ''} onChange={e => setDoctor((p: any) => p ? { ...p, practiceDescription: e.target.value } : p)} />
          </div>
          <div className="form-group sm:col-span-2">
            <label htmlFor="clinic-name" className="form-label">Clinic Name</label>
            <input id="clinic-name" className="form-input" value={doctor.clinicName} onChange={e => setDoctor((p: any) => p ? { ...p, clinicName: e.target.value } : p)} />
          </div>
          <div className="form-group">
            <label htmlFor="email" className="form-label">Email</label>
            <input id="email" type="email" className="form-input" value={doctor.email} onChange={e => setDoctor((p: any) => p ? { ...p, email: e.target.value } : p)} />
          </div>

          {/* Dr. WhatsApp Number */}
          <div className="form-group">
            <label className="form-label" htmlFor="whatsappPhone">Dr. WhatsApp Number</label>
            <input
              id="whatsappPhone"
              type="tel"
              className="form-input"
              placeholder="+91 98765 43210"
              value={doctor.whatsappPhone ?? ''}
              onChange={e => {
                const val = e.target.value
                setDoctor((p: any) => p ? { ...p, whatsappPhone: val } : p)
                if (sameAsWhatsapp) {
                  setDoctor((p: any) => p ? { ...p, phone: val, phones: [val, ...clinicPhones(p).slice(1)] } : p)
                }
              }}
            />
            <p className="text-xs mt-1" style={{ color: 'var(--color-sage)' }}>
              Used internally to send you schedule notifications (booking confirmations, cancellations, daily summary). This number is never displayed anywhere.
            </p>
          </div>

          {/* Clinic Phone */}
          <div className="form-group">
            <ClinicPhonesField
              value={doctor.phones ?? clinicPhones(doctor)}
              lockFirst={sameAsWhatsapp}
              onChange={list => setDoctor((p: any) => p ? { ...p, phones: list, phone: list[0] ?? '' } : p)}
            />
            <label className="flex items-center gap-2 mt-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={sameAsWhatsapp}
                onChange={e => {
                  const checked = e.target.checked
                  setSameAsWhatsapp(checked)
                  if (checked && doctor.whatsappPhone) {
                    setDoctor((p: any) => p ? { ...p, phone: p.whatsappPhone, phones: [p.whatsappPhone, ...clinicPhones(p).slice(1)] } : p)
                  }
                }}
                className="w-4 h-4 rounded"
                style={{ accentColor: 'var(--color-forest)' }}
              />
              <span className="text-sm" style={{ color: 'var(--color-charcoal-mid)' }}>Main number is the same as the Dr. WhatsApp number</span>
            </label>
            <p className="text-xs mt-1" style={{ color: 'var(--color-sage)' }}>
              The first number is the main one, shown on the Call and WhatsApp buttons of your landing page. Every number is shown in the WhatsApp messages sent to patients (booking, reminders, prescriptions).
            </p>
          </div>
          <div className="form-group sm:col-span-2">
            <label htmlFor="clinic-address" className="form-label">Clinic Address</label>
            <textarea id="clinic-address" className="form-textarea" rows={2} value={doctor.address ?? ''} onChange={e => setDoctor((p: any) => p ? { ...p, address: e.target.value } : p)} />
          </div>
          <div className="form-group sm:col-span-2">
            <label htmlFor="google-maps-url" className="form-label">Google Maps URL <span className="text-slate-500 text-xs">(share link for "Get Directions" button)</span></label>
            <input id="google-maps-url" className="form-input" placeholder="https://maps.google.com/..." value={doctor.mapsUrl ?? ''} onChange={e => setDoctor((p: any) => p ? { ...p, mapsUrl: e.target.value } : p)} />
          </div>
          <div className="form-group sm:col-span-2">
            <label htmlFor="clinic-website" className="form-label">Clinic Website <span className="text-slate-500 text-xs">(optional)</span></label>
            <input id="clinic-website" className="form-input" placeholder="https://www.yourclinic.com" value={doctor.websiteUrl ?? ''} onChange={e => setDoctor((p: any) => p ? { ...p, websiteUrl: e.target.value } : p)} />
          </div>
        </div>
      </div>

      {/* Specialty & Theme */}
      <div className="card p-6 space-y-4">
        <h2 className="font-semibold text-slate-800 border-b border-slate-100 pb-3">Specialty & Theme</h2>
        <div className="form-group">
          <label htmlFor="specialty" className="form-label">Specialty</label>
          <select id="specialty" className="form-select" value={doctor.specialty} onChange={e => handleSpecialtyChange(e.target.value)}>
            {SPECIALTIES.map(s => (
              <option key={s.value} value={s.value}>{s.icon} {s.value}</option>
            ))}
          </select>
        </div>
        <div className="form-group">
          <label htmlFor="accent-color" className="form-label flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <Palette size={14} /> Accent Color <span className="text-slate-500 text-xs">(auto-set by specialty, override here)</span>
          </label>
          <div className="flex items-center gap-3 flex-wrap">
            <input id="accent-color"
              type="color"
              className="w-10 h-10 shrink-0 rounded-lg border border-slate-200 cursor-pointer"
              value={doctor.themeColor || "#3B82F6"}
              onChange={e => setDoctor((p: any) => p ? { ...p, themeColor: e.target.value } : p)}
            />
            <input aria-label="Theme colour, hex value" className="form-input w-36" value={doctor.themeColor} onChange={e => setDoctor((p: any) => p ? { ...p, themeColor: e.target.value } : p)} placeholder="#3B82F6" />
            <div className="flex gap-2 flex-wrap">
              {SPECIALTIES.map(s => (
                <button
                  key={s.value}
                  onClick={() => setDoctor((p: any) => p ? { ...p, themeColor: s.color } : p)}
                  title={s.value}
                  className="w-6 h-6 rounded-full border-2 border-white shadow-sm transition-transform hover:scale-110"
                  style={{ backgroundColor: s.color }}
                />
              ))}
            </div>
          </div>
        </div>
        <div className="form-group">
          <label htmlFor="brand-colour" className="form-label flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <Palette size={14} /> Brand Colour <span className="text-slate-500 text-xs">(buttons, headers, PDFs and emails)</span>
          </label>
          <div className="flex items-center gap-3 flex-wrap">
            <input id="brand-colour"
              type="color"
              className="w-10 h-10 shrink-0 rounded-lg border border-slate-200 cursor-pointer"
              value={doctor.theme?.primary || '#0F3D2E'}
              onChange={e => setDoctor((p: any) => p ? { ...p, theme: { primary: e.target.value } } : p)}
            />
            <input aria-label="Brand colour, hex value"
              className="form-input w-36"
              value={doctor.theme?.primary || ''}
              onChange={e => setDoctor((p: any) => p ? { ...p, theme: { primary: e.target.value } } : p)}
              placeholder="Default"
            />
            {doctor.theme?.primary && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDoctor((p: any) => p ? { ...p, theme: { primary: '' } } : p)}>
                Reset to default
              </button>
            )}
          </div>
          <p className="text-xs mt-1" style={{ color: 'var(--color-sage)' }}>Pick a mid-to-dark colour: white text sits on top of it. Very light colours are rejected.</p>
        </div>
      </div>

      {/* Payment Details */}
      <div className="card p-6 space-y-4">
        <h2 className="font-semibold text-slate-800 border-b border-slate-100 pb-3">Payment Details</h2>
        <div className="form-group">
          <label htmlFor="upi-id" className="form-label">UPI ID</label>
          <input id="upi-id" className="form-input" placeholder="doctor@upi" value={doctor.paymentDetails?.upiId ?? ''} onChange={e => setDoctor((p: any) => p ? { ...p, paymentDetails: { ...p.paymentDetails, upiId: e.target.value } } : p)} />
        </div>
        <div className="form-group">
          <label htmlFor="bank-details" className="form-label">Bank Details</label>
          <textarea id="bank-details" className="form-textarea" rows={2} placeholder="Bank name, Account no, IFSC..." value={doctor.paymentDetails?.bankDetails ?? ''} onChange={e => setDoctor((p: any) => p ? { ...p, paymentDetails: { ...p.paymentDetails, bankDetails: e.target.value } } : p)} />
        </div>
        <div className="form-group">
          <span className="form-label block">QR Code Image</span>
          <div className="flex items-center gap-4">
            <div className="w-28 h-28 rounded-xl border-2 border-dashed border-slate-200 flex items-center justify-center overflow-hidden bg-slate-50">
              {(qrPreview || doctor.paymentDetails?.qrCodeUrl) ? (
                <Image src={qrPreview ?? doctor.paymentDetails?.qrCodeUrl!} alt="QR Code" width={112} height={112} className="w-full h-full object-contain" />
              ) : (
                <Upload size={24} className="text-slate-300" />
              )}
            </div>
            <div className="space-y-2">
              <button type="button" onClick={() => qrInputRef.current?.click()} className="btn btn-outline btn-sm">
                <Upload size={14} /> Upload QR Code
              </button>
              <p className="text-xs text-slate-500">PNG, JPG · Max 2MB</p>
            </div>
            <input ref={qrInputRef} type="file" accept="image/*" className="hidden" onChange={handleQrChange} />
          </div>
        </div>
      </div>
      </TabPanel>

      <TabPanel idPrefix="settings" tab="appointments" active={tab === 'appointments'} className="space-y-6">
      {/* Appointment Settings */}
      <div className="card p-6 space-y-4">
        <h2 className="font-semibold text-slate-800 border-b border-slate-100 pb-3">Appointment Settings</h2>
        <div className="form-group">
          <label htmlFor="slot-duration" className="form-label">Slot Duration (minutes)</label>
          <select id="slot-duration" className="form-select" value={doctor.slotDurationMins} onChange={e => setDoctor((p: any) => p ? { ...p, slotDurationMins: parseInt(e.target.value) } : p)}>
            {[5, 10, 15, 20, 30, 45, 60].map(d => (
              <option key={d} value={d}>{d} minutes</option>
            ))}
          </select>
        </div>

        <div className="form-group">
          <span id="reminder-intervals-label" className="form-label block">Reminder Intervals (hours before appointment)</span>
          <div className="flex gap-3 flex-wrap" role="group" aria-labelledby="reminder-intervals-label">
            {[1, 2, 4, 6, 12, 24, 48].map(h => {
              const active = (doctor.reminderIntervals ?? []).includes(h)
              return (
                <button
                  key={h}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    const current = doctor.reminderIntervals ?? []
                    const updated = active ? current.filter(x => x !== h) : [...current, h].sort((a, b) => b - a)
                    setDoctor((p: any) => p ? { ...p, reminderIntervals: updated } : p)
                  }}
                  className={`px-3 py-1.5 rounded-lg text-sm font-medium border transition-all ${
                    active ? 'bg-brand text-white border-brand' : 'bg-white border-slate-200 text-slate-600'
                  }`}
                >
                  {h}h
                </button>
              )
            })}
          </div>
        </div>

        {/* Daily Summary Time */}
        <div className="form-group pt-4 border-t border-slate-100">
          <label className="form-label" htmlFor="summaryHour">Daily WhatsApp Summary Time</label>
          <div className="flex items-center gap-3">
            <select
              id="summaryHour"
              className="form-select w-40"
              value={doctor.summaryHour ?? 10}
              onChange={e => setDoctor((p: any) => p ? { ...p, summaryHour: parseInt(e.target.value) } : p)}
            >
              {Array.from({ length: 24 }, (_, i) => {
                const label = i === 0 ? '12:00 AM' : i < 12 ? `${i}:00 AM` : i === 12 ? '12:00 PM' : `${i - 12}:00 PM`
                return <option key={i} value={i}>{label}</option>
              })}
            </select>
            <p className="text-sm" style={{ color: 'var(--color-sage)' }}>
              You'll receive today's appointment schedule on WhatsApp at this time every day.
            </p>
          </div>
        </div>

        <div className="form-group pt-4 border-t border-slate-100">
          <label className="flex items-center gap-3 cursor-pointer">
            <Switch checked={doctor.enableChiefComplaint ?? true} onChange={next => setDoctor((p: any) => p ? { ...p, enableChiefComplaint: next } : p)} />
            <div>
              <span className="font-medium text-slate-700">Enable Chief Complaint Field</span>
              <p className="text-xs text-slate-500 mt-0.5">When enabled, patients will be required to provide their chief complaint during the online booking flow.</p>
            </div>
          </label>
        </div>

        <div className="form-group pt-4 border-t border-slate-100">
          <label className="flex items-center gap-3 cursor-pointer">
            <Switch checked={doctor.enableMedicalHistory ?? true} onChange={next => setDoctor((p: any) => p ? { ...p, enableMedicalHistory: next } : p)} />
            <div>
              <span className="font-medium text-slate-700">Enable Medical History Field</span>
              <p className="text-xs text-slate-500 mt-0.5">When enabled, patients will have the option to provide their medical history during the online booking flow.</p>
            </div>
          </label>
        </div>
      </div>

      {/* Clinic Timings */}
      <div className="card p-6 space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <h2 className="font-semibold text-slate-800">Clinic Timings</h2>
          <button
            type="button"
            onClick={copyMondayToWeekdays}
            className="btn btn-outline btn-sm flex items-center gap-1.5"
            title="Copy Monday timings to Tue–Fri"
          >
            <Copy size={13} /> Copy Mon → Weekdays
          </button>
        </div>
        <div className="space-y-4">
          {DAYS_OF_WEEK.map(day => {
            const timing = (doctor.timings as WeeklyTimings)[day] ?? DEFAULT_TIMINGS[day]
            // Detect full-day mode: no meaningful evening timing
            const isFullDay = timing.open &&
              timing.morning?.start && timing.morning?.end &&
              (!timing.evening?.start && !timing.evening?.end)

            return (
              <div key={day} className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <Switch checked={timing.open} onChange={() => handleDayOpenToggle(day)} />
                    <span className="font-medium text-slate-700 capitalize">{day}</span>
                  </label>
                  {!timing.open && <span className="text-xs text-red-600">Closed</span>}
                </div>

                {timing.open && (
                  <div className="pl-0 min-[480px]:pl-12 space-y-2">
                    {/* Mode toggle */}
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          // Switch to shift mode: restore default morning + evening
                          handleTimingChange(day, 'morning', 'start', '09:00')
                          handleTimingChange(day, 'morning', 'end', '13:00')
                          handleTimingChange(day, 'evening', 'start', '17:00')
                          handleTimingChange(day, 'evening', 'end', '20:00')
                        }}
                        className={`px-3 py-1 rounded-md text-xs font-medium border transition-all ${!isFullDay ? 'bg-brand text-white border-brand' : 'bg-white border-slate-200 text-slate-500'}`}
                      >
                        Morning + Evening
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          // Switch to full-day mode: morning has full range, clear evening
                          handleTimingChange(day, 'morning', 'start', timing.morning?.start || '10:00')
                          handleTimingChange(day, 'morning', 'end', timing.evening?.end || '21:00')
                          handleTimingChange(day, 'evening', 'start', '')
                          handleTimingChange(day, 'evening', 'end', '')
                        }}
                        className={`px-3 py-1 rounded-md text-xs font-medium border transition-all ${isFullDay ? 'bg-brand text-white border-brand' : 'bg-white border-slate-200 text-slate-500'}`}
                      >
                        Full Day
                      </button>
                    </div>

                    {isFullDay ? (
                      <div className="space-y-1">
                        <p className="text-xs text-slate-500 font-medium">HOURS</p>
                        <div className="flex gap-2 items-center">
                          <input aria-label={`${day} start time`} type="time" className="form-input text-sm py-1.5 px-2 flex-1 min-w-0" value={timing.morning?.start ?? ''} onChange={e => handleTimingChange(day, 'morning', 'start', e.target.value)} />
                          <span className="text-slate-500 text-xs">–</span>
                          <input aria-label={`${day} end time`} type="time" className="form-input text-sm py-1.5 px-2 flex-1 min-w-0" value={timing.morning?.end ?? ''} onChange={e => handleTimingChange(day, 'morning', 'end', e.target.value)} />
                        </div>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1">
                          <p className="text-xs text-slate-500 font-medium">MORNING</p>
                          <div className="flex gap-2 items-center">
                            <input aria-label={`${day} morning start time`} type="time" className="form-input text-sm py-1.5 px-2 flex-1 min-w-0" value={timing.morning?.start ?? ''} onChange={e => handleTimingChange(day, 'morning', 'start', e.target.value)} />
                            <span className="text-slate-500 text-xs">–</span>
                            <input aria-label={`${day} morning end time`} type="time" className="form-input text-sm py-1.5 px-2 flex-1 min-w-0" value={timing.morning?.end ?? ''} onChange={e => handleTimingChange(day, 'morning', 'end', e.target.value)} />
                          </div>
                        </div>
                        <div className="space-y-1">
                          <p className="text-xs text-slate-500 font-medium">EVENING</p>
                          <div className="flex gap-2 items-center">
                            <input aria-label={`${day} evening start time`} type="time" className="form-input text-sm py-1.5 px-2 flex-1 min-w-0" value={timing.evening?.start ?? ''} onChange={e => handleTimingChange(day, 'evening', 'start', e.target.value)} />
                            <span className="text-slate-500 text-xs">–</span>
                            <input aria-label={`${day} evening end time`} type="time" className="form-input text-sm py-1.5 px-2 flex-1 min-w-0" value={timing.evening?.end ?? ''} onChange={e => handleTimingChange(day, 'evening', 'end', e.target.value)} />
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>

      <PatientPlansSection value={doctor.patientPlans} onChange={patientPlans => setDoctor(p => (p ? { ...p, patientPlans } : p))} />
      </TabPanel>

      <TabPanel idPrefix="settings" tab="prescriptions" active={tab === 'prescriptions'} className="space-y-6">
      <RxFieldsSection value={doctor.rxSettings} onChange={rxSettings => setDoctor(p => (p ? { ...p, rxSettings } : p))} />

      <AdviceSection value={doctor.adviceOptions} onChange={adviceOptions => setDoctor(p => (p ? { ...p, adviceOptions } : p))} />

      <PrintingSection value={doctor} onChange={patch => setDoctor(p => (p ? { ...p, ...patch } : p))} />
      </TabPanel>

      <TabPanel idPrefix="settings" tab="public" active={tab === 'public'} className="space-y-6">
      <ShowcaseSection />
      <BottomBarSection value={doctor.bottomNav} />

      <GoogleReviewsSection
        clinicName={doctor.clinicName}
        placeId={doctor.googlePlaceId}
        showReviews={doctor.showGoogleReviews ?? true}
        onChange={patch => setDoctor(p => (p ? { ...p, ...patch } : p))}
      />
      <VideosSection links={doctor.youtubeLinks || []} onChange={links => setDoctor(p => (p ? { ...p, youtubeLinks: links } : p))} />

      {/* Products Catalog */}
      <div className="card p-6 space-y-4">
        <h2 className="font-semibold text-slate-800 border-b border-slate-100 pb-3">Products / Services</h2>
        <p className="text-sm text-slate-500 mb-2">List up to 10 products or services on your vCard. Patients can tap "Enquire" to WhatsApp you about them.</p>
        <div className="space-y-6">
          {(doctor.products || []).map((prod, idx) => (
            <div key={prod.id} className="relative border border-slate-200 rounded-lg p-4 bg-slate-50/50">
              <button type="button" onClick={() => handleRemoveProduct(idx)} aria-label={`Remove ${prod.name || 'product'}`} className="absolute top-3 right-3 text-red-600 hover:text-red-700">
                <X size={18} />
              </button>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                <div className="sm:col-span-1 flex flex-col items-center gap-2">
                  <label className="w-full aspect-square rounded-lg border-2 border-dashed border-slate-300 flex flex-col items-center justify-center overflow-hidden bg-white cursor-pointer hover:bg-slate-50 transition-colors group relative">
                    {prod.photoUrl ? (
                      <>
                        <Image src={prod.photoUrl} alt={prod.name} width={120} height={120} className="w-full h-full object-cover group-hover:opacity-50 transition-opacity" />
                        <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                          <Upload size={24} className="text-white drop-shadow-md" />
                        </div>
                      </>
                    ) : (
                      <div className="flex flex-col items-center gap-2 text-slate-500 group-hover:text-forest transition-colors">
                        <Upload size={24} />
                        <span className="text-xs font-medium uppercase tracking-wider">Upload Image</span>
                      </div>
                    )}
                    <input type="file" accept="image/*" className="hidden" onChange={e => handleProductPhoto(idx, e)} />
                  </label>
                </div>
                <div className="sm:col-span-3 space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label htmlFor={`product-name-${prod.id}`} className="text-xs font-semibold text-slate-500 uppercase">Product Name</label>
                      <input id={`product-name-${prod.id}`} className="form-input text-sm" placeholder="e.g. Skin Care Kit" value={prod.name} onChange={e => handleProductChange(idx, 'name', e.target.value)} />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor={`product-price-${prod.id}`} className="text-xs font-semibold text-slate-500 uppercase">Price</label>
                      <input id={`product-price-${prod.id}`} className="form-input text-sm" placeholder="₹1500" value={prod.price} onChange={e => handleProductChange(idx, 'price', e.target.value)} />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <label htmlFor={`product-description-${prod.id}`} className="text-xs font-semibold text-slate-500 uppercase">Description</label>
                    <textarea id={`product-description-${prod.id}`} className="form-textarea text-sm" rows={2} placeholder="Brief description of the product..." value={prod.description} onChange={e => handleProductChange(idx, 'description', e.target.value)} />
                  </div>
                </div>
              </div>
            </div>
          ))}
          {(doctor.products || []).length < 10 && (
            <button type="button" onClick={handleAddProduct} className="btn btn-outline btn-sm">
              + Add Product ({(doctor.products || []).length}/10)
            </button>
          )}
        </div>
      </div>
      </TabPanel>

      <TabPanel idPrefix="settings" tab="account" active={tab === 'account'} className="space-y-6">
      <ImportPatientsSection />

      <PasswordSection />
      </TabPanel>

      {/* Sticky Save Bar: the message is here so that it is seen however far down the page the doctor is */}
      <div className="sticky bottom-4 z-30 mt-8 space-y-2">
        {notice && <Alert className="shadow-lg !bg-[#FBEFEA]">{notice}</Alert>}
        <button onClick={handleSave} className="btn btn-primary btn-lg w-full shadow-xl shadow-primary/20 ring-1 ring-black/5" disabled={saving}>
          {saved ? <><Check size={18} /> Saved Successfully!</> : saving ? 'Saving...' : <><Save size={18} /> Save All Settings</>}
        </button>
      </div>
    </div>
  )
}

import { getTenant } from '@/lib/tenant/resolve'
import { clinicPhones } from '@/lib/clinicPhones'
import { toPublicShowcase } from '@/lib/showcase'
import { cleanBottomNav } from '@/lib/bottomNav'
import { tenantDb } from '@/lib/db/tenant'
import { tenantHasFeature } from '@/lib/tenant/features'
import { FieldValue } from 'firebase-admin/firestore'
import PatientPortal from '@/components/patient/PatientPortal'
import { getClinicGoogleReviews } from '@/lib/googleReviews'
import type { WeeklyTimings } from '@/lib/constants'

export const dynamic = 'force-dynamic'

export default async function HomePage() {
  const tenant = await getTenant()
  const doctorDoc = tenant ? await tenantDb(tenant).profile().get() : null

  if (!tenant || !doctorDoc?.exists) {
    return (
      <div id="main-content" role="main" className="min-h-screen flex items-center justify-center">
        <div className="text-center p-8">
          <h1 className="text-2xl font-bold text-slate-800 mb-2">Clinic Not Configured</h1>
          <p className="text-slate-500">Please contact the administrator to set up the clinic.</p>
        </div>
      </div>
    )
  }

  const doctor = { id: doctorDoc.id, ...doctorDoc.data() } as any

  // Increment page views in background
  tenantDb(tenant).profile().update({ 
    pageViews: FieldValue.increment(1) 
  }).catch(e => console.error('Failed to increment page views', e))

  // Load cached Google reviews if connected & enabled (never blocks or fails the page)
  const googleReviews =
    doctor.googlePlaceId && doctor.showGoogleReviews !== false
      ? await getClinicGoogleReviews(tenant, doctor.googlePlaceId).catch(() => null)
      : null

  return (
    <PatientPortal
      googleReviews={googleReviews}
      // Explicit whitelist: this crosses into a Client Component, so everything
      // here is sent to the visitor's browser. Never spread the raw profile —
      // it holds private fields (whatsappPhone, email, ownerUid, flags) and
      // Firestore Timestamps, which can't be serialized.
      doctor={{
        id: doctor.id,
        name: doctor.name,
        clinicName: doctor.clinicName,
        specialty: doctor.specialty,
        themeColor: doctor.themeColor ?? '',
        slotDurationMins: doctor.slotDurationMins,
        consultationFee: doctor.consultationFee ?? null,
        followUpFee: doctor.followUpFee ?? null,
        logoUrl: doctor.logoUrl ?? null,
        address: doctor.address ?? null,
        mapsUrl: doctor.mapsUrl ?? null,
        phone: doctor.phone ?? null,
        phones: clinicPhones(doctor),
        qualifications: doctor.qualifications ?? null,
        practiceDescription: doctor.practiceDescription ?? null,
        photoUrl: doctor.photoUrl ?? null,
        registrationNumber: doctor.registrationNumber,
        youtubeLinks: tenantHasFeature(tenant, 'videos') ? (doctor.youtubeLinks as string[]) ?? [] : [],
        products: tenantHasFeature(tenant, 'products') ? (doctor.products as any[]) ?? [] : [],
        showcase: toPublicShowcase(doctor.showcase),
        bottomNav: cleanBottomNav(doctor.bottomNav),
        pageViews: doctor.pageViews ?? 0,
        paymentDetails: doctor.paymentDetails as any,
        timings: doctor.timings as unknown as WeeklyTimings,
      }}
    />
  )
}

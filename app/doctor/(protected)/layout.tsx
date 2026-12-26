import Link from 'next/link'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { getSession } from '@/lib/auth/session'
import { getTenant } from '@/lib/tenant/resolve'
import { tenantDb } from '@/lib/db/tenant'
import DoctorSidebar from '@/components/doctor/DoctorSidebar'
import { QuickSearch } from '@/components/doctor/QuickSearch'
import { SIDEBAR_COOKIE } from '@/components/doctor/nav'
import { Toaster } from '@/components/ui/Toaster'
import SiteFooter from '@/components/SiteFooter'
import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: { default: 'Dashboard', template: '%s | Doctor Dashboard' },
}

export default async function DoctorLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const session = await getSession()
  if (!session) {
    redirect('/doctor/login')
  }

  const tenant = await getTenant()
  const doctorDoc = tenant ? await tenantDb(tenant).profile().get() : null
  const doctorProfile = doctorDoc?.exists ? doctorDoc.data() : null

  const rawDoctorName = doctorProfile?.name || session.name || 'Doctor'
  const doctorName = rawDoctorName.replace(/^Dr\.?\s*/i, '')
  const clinicName = doctorProfile?.clinicName || session.clinicName || 'Clinic'
  const logoUrl = doctorProfile?.logoUrl ?? null
  const collapsed = (await cookies()).get(SIDEBAR_COOKIE)?.value === 'collapsed'

  return (
    <div className="min-h-screen flex" style={{ backgroundColor: 'var(--color-linen)' }}>
      {/* Sidebar */}
      <DoctorSidebar
        role={session.role}
        doctorName={doctorName}
        clinicName={clinicName}
        logoUrl={logoUrl}
        defaultCollapsed={collapsed}
      />
      <QuickSearch role={session.role} />
      <Toaster />

      {/* Main content */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Mobile top bar: stays at the top while the page scrolls; the clinic name takes you to the Dashboard */}
        <div
          className="lg:hidden sticky top-0 z-40 pl-4 pr-16 py-3 flex items-center flex-shrink-0"
          style={{
            background: 'var(--color-forest)',
            borderBottom: '1px solid rgba(255,255,255,0.08)',
          }}
        >
          <Link href="/doctor/dashboard" className="block min-w-0 rounded-md -mx-1 px-1 py-0.5" style={{ color: '#FFFFFF' }}>
            <span
              className="block font-bold text-white text-sm leading-snug truncate"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {clinicName}
            </span>
            <span className="block text-xs truncate" style={{ color: '#FFFFFF' }}>
              Dr. {doctorName}
            </span>
          </Link>
          {/* the menu button is rendered inside DoctorSidebar and sits in the right of this bar */}
        </div>

        <main
          id="main-content"
          className="flex-1 p-4 md:p-6 lg:p-8"
          style={{ backgroundColor: 'var(--color-linen)' }}
        >
          {children}
        </main>

        <SiteFooter />
      </div>
    </div>
  )
}

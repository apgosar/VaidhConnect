import { notFound } from 'next/navigation'
import { BarChart3 } from 'lucide-react'
import type { Metadata } from 'next'
import { InsightsReport } from '@/components/doctor/insights/InsightsReport'
import { PeriodPicker } from '@/components/doctor/insights/PeriodPicker'
import { Alert } from '@/components/ui/Alert'
import { EmptyState } from '@/components/ui/EmptyState'
import { requirePermission } from '@/lib/auth/guard'
import { resolvePeriod } from '@/lib/insights'
import { loadInsights } from '@/lib/modules/insights'
import { getTenant } from '@/lib/tenant/resolve'
import { ymdInTz } from '@/lib/time'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Insights' }

export default async function InsightsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requirePermission('insights:view') // the layout checks too, but it does not run again on every navigation
  const tenant = await getTenant()
  if (!tenant) notFound()

  const now = new Date()
  const today = ymdInTz(now, tenant.timezone)
  const period = resolvePeriod(await searchParams, today)
  const insights = typeof period === 'string' ? null : await loadInsights(tenant, period, now)
  const nothing = insights && !insights.visits.now && !insights.cancelled && !insights.noShow && !insights.collections?.count

  return (
    <div className="space-y-5 max-w-6xl">
      <div>
        <h1 className="text-2xl font-bold" style={{ fontFamily: 'var(--font-display)', color: 'var(--color-charcoal)' }}>Insights</h1>
        <p className="text-sm" style={{ color: 'var(--color-sage)' }}>Your clinic in numbers, for any month or dates you choose.</p>
      </div>
      {/* Keyed so that Back, or a new choice, shows the period the page is really for. */}
      <PeriodPicker key={typeof period === 'string' ? 'invalid' : `${period.kind}:${period.from}:${period.to}`} period={typeof period === 'string' ? null : period} today={today} />
      {typeof period === 'string' ? <Alert>{period}</Alert>
        : nothing ? <EmptyState icon={<BarChart3 size={32} />} title={`No visits in ${period.label}`} hint="Choose another month or a wider range of dates." />
        : <InsightsReport insights={insights!} period={period} />}
    </div>
  )
}

import Link from 'next/link'
import { PlanBadge } from '@/components/doctor/PlanBadge'
import { Section } from '@/components/ui/Card'
import { LangText } from '@/components/ui/LangText'
import { dayLabel, type Change, type Insights, type Period } from '@/lib/insights'
import { BarList, ColumnChart, percent } from './InsightCharts'

const MAX_TIED = 3
const rupees = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`
const count = (n: number, noun: string) => `${n.toLocaleString('en-IN')} ${noun}${n === 1 ? '' : 's'}`

/**
 * "Up 20% from the 30 days before", in words so it does not rely on an arrow or a colour. A rise too steep for a
 * percentage to mean much (the clinic was only starting then) gives the earlier number instead.
 */
function changeText({ now, before }: Change, days: number, format = (n: number) => n.toLocaleString('en-IN')): string {
  const span = days === 1 ? 'the day before' : `the ${days} days before`
  if (!before) return now ? `None in ${span}` : `Same as ${span}`
  const change = Math.round(((now - before) / before) * 100)
  if (change > 200) return `Up from ${format(before)} in ${span}`
  return change === 0 ? `About the same as ${span}` : `${change > 0 ? 'Up' : 'Down'} ${Math.abs(change)}% from ${span}`
}

function Highlight({ label, note, children }: { label: string; note?: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0 rounded-lg p-4" style={{ background: 'rgba(255,255,255,0.08)' }}>
      <dt className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--color-gold-light)' }}>{label}</dt>
      <dd className="mt-1 text-xl font-bold leading-snug break-words" style={{ fontFamily: 'var(--font-display)' }}>{children}</dd>
      {note && <dd className="mt-1 text-xs">{note}</dd>}
    </div>
  )
}

function Figure({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-sm" style={{ color: 'var(--color-sage)' }}>{label}</dt>
      <dd className="text-2xl font-bold break-words" style={{ fontFamily: 'var(--font-display)' }}>{value}</dd>
      {note && <dd className="text-xs" style={{ color: 'var(--color-sage)' }}>{note}</dd>}
    </div>
  )
}

export function InsightsReport({ insights: s, period }: { insights: Insights; period: Period }) {
  const total = s.visits.now
  const unrecorded = s.kinds.find(k => k.kind === 'unrecorded')?.value ?? 0
  const days = s.busiestDays?.days ?? []
  const top = s.topPatients.slice(0, Math.min(s.topTied, MAX_TIED))
  const more = (n: number) => (n > MAX_TIED ? <span className="text-sm font-normal"> +{n - MAX_TIED} more</span> : null)

  return (
    <div className="space-y-5">
      <section aria-labelledby="insights-highlights" className="rounded-2xl p-5 md:p-6 text-white" style={{ background: 'var(--color-forest)' }}>
        <h2 id="insights-highlights" className="text-xl md:text-2xl font-bold" style={{ fontFamily: 'var(--font-display)' }}>{period.label}</h2>
        <dl className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Highlight label="Visits" note={changeText(s.visits, period.days)}>{total.toLocaleString('en-IN')}</Highlight>
          <Highlight label="Patients seen" note={changeText(s.patients, period.days)}>{s.patients.now.toLocaleString('en-IN')}</Highlight>
          <Highlight label={days.length > 1 ? 'Busiest days' : 'Busiest day'} note={s.busiestDays ? `${count(s.busiestDays.visits, 'visit')}${days.length > 1 ? ' each' : ''}` : undefined}>
            {days.length ? <>{days.slice(0, MAX_TIED).map(d => <span key={d} className="block">{dayLabel(d)}</span>)}{more(days.length)}</> : 'None'}
          </Highlight>
          <Highlight label={s.topTied > 1 ? 'Most frequent patients' : 'Most frequent patient'} note={top[0] ? `${count(top[0].visits, 'visit')}${s.topTied > 1 ? ' each' : ''}` : undefined}>
            {top.length ? <>{top.map(p => <Link key={p.id} href={`/doctor/patients/${p.id}`} className="block underline underline-offset-4 decoration-1"><LangText>{p.name}</LangText></Link>)}{more(s.topTied)}</> : 'None'}
          </Highlight>
        </dl>
      </section>

      {total > 0 && (
        <>
          <div className="grid gap-5 lg:grid-cols-2">
            <Section title="How patients were seen">
              <BarList bars={s.kinds} total={total} />
              {unrecorded > 0 && (
                <p className="text-xs" style={{ color: 'var(--color-sage)' }}>
                  “Not recorded” visits have no consultation type on the prescription. Choose one when you write it to have the visit counted here.
                </p>
              )}
            </Section>

            <Section title="Plan and non-plan patients" description="Number of patients, by the plan each is on today.">
              <BarList total={s.patients.now} bars={s.plans.map(p => ({
                key: p.plan?.id ?? p.label,
                label: p.plan ? <><PlanBadge plan={p.plan} className="mr-2" />{p.label}</> : p.label,
                value: p.patients, note: count(p.visits, 'visit'),
              }))} />
            </Section>
          </div>

          <Section title={s.trend.by === 'day' ? 'Visits each day' : 'Visits each month'}>
            <ColumnChart bars={s.trend.bars} name="Visits over the period" heading={s.trend.by === 'day' ? 'Day' : 'Month'} />
          </Section>

          <div className="grid gap-5 lg:grid-cols-2">
            <Section title="Days of the week"><ColumnChart bars={s.weekdays} name="Visits by day of the week" heading="Day" /></Section>
            <Section title="Time of day"><ColumnChart bars={s.hours} name="Visits by the hour they started" heading="Hour starting" /></Section>
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <Section title="Most frequent patients">
              {s.topPatients.length ? (
                <ol className="text-sm">
                  {s.topPatients.map(p => (
                    <li key={p.id} className="flex items-center gap-2 py-2" style={{ borderBottom: '1px solid var(--color-sage-border)' }}>
                      <Link href={`/doctor/patients/${p.id}`} className="min-w-0 break-words font-semibold underline" style={{ color: 'var(--color-link)' }}><LangText>{p.name}</LangText></Link>
                      <PlanBadge plan={p.plan} />
                      <span className="ml-auto shrink-0 font-tabular">{count(p.visits, 'visit')}</span>
                    </li>
                  ))}
                </ol>
              ) : <p className="text-sm" style={{ color: 'var(--color-sage)' }}>No patient records for these visits.</p>}
            </Section>

            <Section title="New and returning patients" description="New means a first visit recorded in this app.">
              <BarList total={s.patients.now} bars={[{ label: 'New', value: s.newPatients }, { label: 'Returning', value: s.returningPatients }]} />
            </Section>

            <Section title="Age"><BarList bars={s.ages} total={s.patients.now} /></Section>
            <Section title="Gender"><BarList bars={s.genders} total={s.patients.now} /></Section>
          </div>
        </>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        {s.complaints.length > 0 && <Section title="Most common complaints"><BarList bars={s.complaints} /></Section>}

        {s.collections && (
          <Section title="Collections" description="Payments logged in the app, by the date they were paid.">
            <dl className="grid grid-cols-2 gap-4">
              <Figure label="Collected" value={rupees(s.collections.total.now)} note={changeText(s.collections.total, period.days, rupees)} />
              <Figure label="Average payment" value={s.collections.count ? rupees(s.collections.total.now / s.collections.count) : '–'} note={count(s.collections.count, 'payment')} />
            </dl>
            {s.collections.count > 0 && <BarList bars={s.collections.modes} total={s.collections.total.now} format={rupees} />}
          </Section>
        )}

        <Section title="Missed and moved">
          <dl className="grid grid-cols-3 gap-4">
            <Figure label="Cancelled" value={String(s.cancelled)} />
            <Figure label="No-show" value={String(s.noShow)} note={s.noShow ? `${percent(s.noShow, s.noShow + total)} of those expected` : undefined} />
            <Figure label="Rescheduled" value={String(s.rescheduled)} />
          </dl>
        </Section>
      </div>
    </div>
  )
}

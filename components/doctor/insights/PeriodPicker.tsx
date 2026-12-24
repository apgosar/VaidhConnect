'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/Button'
import { Chip } from '@/components/ui/Chip'
import { SelectField, TextField } from '@/components/ui/Field'
import { Spinner } from '@/components/ui/Spinner'
import type { Period, PeriodKind } from '@/lib/insights'

const CHOICES: [PeriodKind, string][] = [
  ['this-month', 'This month'], ['last-month', 'Last month'], ['ytd', 'Year to date'], ['month', 'Choose a month'], ['custom', 'Custom dates'],
]
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const YEARS_BACK = 5

/** Chooses the period. The choice is kept in the page address, so refresh, Back and bookmarks all work. */
export function PeriodPicker({ period, today }: { period: Period | null; today: string }) {
  const router = useRouter()
  const [loading, startLoading] = useTransition()
  const [kind, setKind] = useState<PeriodKind>(period?.kind ?? 'custom')
  const [month, setMonth] = useState((period?.from ?? today).slice(0, 7))
  const [from, setFrom] = useState(period?.from ?? `${today.slice(0, 7)}-01`)
  const [to, setTo] = useState(period?.to ?? today)

  const open = (query: Record<string, string>) => startLoading(() => router.push(`/doctor/insights?${new URLSearchParams(query)}`))
  const choose = (next: PeriodKind) => {
    setKind(next)
    if (next !== 'month' && next !== 'custom') open({ period: next })
  }

  const [year, monthNo] = month.split('-')
  const thisYear = Number(today.slice(0, 4))
  const years = [...new Set([...Array.from({ length: YEARS_BACK + 1 }, (_, i) => String(thisYear - i)), year])].sort().reverse()
  const notStarted = month > today.slice(0, 7)

  return (
    <div className="card p-4 space-y-4">
      <div role="group" aria-label="Period" className="flex flex-wrap items-center gap-2">
        {CHOICES.map(([value, label]) => <Chip key={value} selected={kind === value} onClick={() => choose(value)}>{label}</Chip>)}
        {loading && <Spinner className="w-5 h-5" />}
      </div>

      {kind === 'month' && (
        <form className="flex flex-wrap items-end gap-3" onSubmit={e => { e.preventDefault(); open({ period: 'month', month }) }}>
          <SelectField label="Month" value={monthNo} onChange={e => setMonth(`${year}-${e.target.value}`)}>
            {MONTHS.map((name, i) => <option key={name} value={String(i + 1).padStart(2, '0')}>{name}</option>)}
          </SelectField>
          <SelectField label="Year" value={year} onChange={e => setMonth(`${e.target.value}-${monthNo}`)}>
            {years.map(y => <option key={y} value={y}>{y}</option>)}
          </SelectField>
          <Button type="submit" loading={loading} disabled={notStarted}>Show</Button>
          {notStarted && <p role="status" className="text-sm w-full" style={{ color: 'var(--color-sage)' }}>That month has not started yet.</p>}
        </form>
      )}

      {kind === 'custom' && (
        <form className="flex flex-wrap items-end gap-3" onSubmit={e => { e.preventDefault(); open({ period: 'custom', from, to }) }}>
          <TextField label="First day" type="date" value={from} max={today} onChange={e => { setFrom(e.target.value); if (to < e.target.value) setTo(e.target.value) }} required />
          <TextField label="Last day" type="date" value={to} min={from} max={today} onChange={e => setTo(e.target.value)} required />
          <Button type="submit" loading={loading}>Show</Button>
        </form>
      )}
    </div>
  )
}

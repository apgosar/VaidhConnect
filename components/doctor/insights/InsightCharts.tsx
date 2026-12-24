import type { Bar } from '@/lib/insights'

/** Every chart here shows one measure, so all bars share one colour and the numbers are always written out. */
const BAR = 'var(--color-pine)'
const TRACK = 'var(--color-linen-dark)'

export const percent = (part: number, whole: number) => (whole ? `${Math.round((part / whole) * 100)}%` : '0%')

/** Horizontal bars for named groups. With `total`, each also shows its share. */
export function BarList({ bars, total, format = String }: {
  bars: { key?: string; label: React.ReactNode; value: number; note?: string }[]
  total?: number
  format?: (n: number) => string
}) {
  const max = Math.max(1, ...bars.map(b => b.value))
  return (
    <ul className="space-y-3">
      {bars.map((b, i) => (
        <li key={b.key ?? i}>
          <div className="flex justify-between gap-3 text-sm">
            <span className="min-w-0 break-words">{b.label}</span>
            <span className="shrink-0 font-tabular">
              <strong>{format(b.value)}</strong>
              {total !== undefined && <span style={{ color: 'var(--color-sage)' }}> · {percent(b.value, total)}</span>}
            </span>
          </div>
          <div aria-hidden="true" className="mt-1 h-2 rounded-r" style={{ background: TRACK }}>
            <div className="h-full rounded-r" style={{ width: `${(b.value / max) * 100}%`, background: BAR }} />
          </div>
          {b.note && <p className="text-xs mt-1" style={{ color: 'var(--color-sage)' }}>{b.note}</p>}
        </li>
      ))}
    </ul>
  )
}

/** Upright bars for things in order (days, weekdays, hours). Hover shows a bar's number; the table underneath has them all. */
export function ColumnChart({ bars, name, heading }: { bars: Bar[]; name: string; heading: string }) {
  const max = Math.max(1, ...bars.map(b => b.value))
  const peak = bars.findIndex(b => b.value === max)
  const writeAll = bars.length <= 14
  const every = bars.length <= 7 ? 1 : Math.ceil(bars.length / 6)
  return (
    <div>
      <div aria-hidden="true" className="flex items-stretch gap-0.5" style={{ height: '10rem' }}>
        {bars.map((b, i) => (
          <div key={b.label} className="group relative flex-1 min-w-0 flex flex-col justify-end pt-6">
            <div className="relative mx-auto w-full" style={{ height: `${(b.value / max) * 100}%`, maxWidth: '2.5rem', background: BAR, borderRadius: '4px 4px 0 0' }}>
              {b.value > 0 && (writeAll || i === peak) && (
                <span className="absolute bottom-full left-1/2 -translate-x-1/2 text-xs font-semibold font-tabular">{b.value}</span>
              )}
            </div>
            <span className={`pointer-events-none absolute top-0 z-10 hidden whitespace-nowrap rounded px-2 py-1 text-xs text-white group-hover:block ${i < bars.length / 3 ? 'left-0' : i > (bars.length * 2) / 3 ? 'right-0' : 'left-1/2 -translate-x-1/2'}`}
              style={{ background: 'var(--color-charcoal)' }}>
              {b.label}: {b.value}
            </span>
          </div>
        ))}
      </div>
      <div aria-hidden="true" className="flex gap-0.5 pt-1" style={{ borderTop: '1px solid var(--color-sage-light)', color: 'var(--color-sage)' }}>
        {bars.map((b, i) => (
          <span key={b.label} className="relative flex-1 min-w-0 h-5 text-xs">
            {i % every === 0 && <span className={`absolute whitespace-nowrap ${every === 1 ? 'left-1/2 -translate-x-1/2' : 'left-0'}`}>{b.label}</span>}
          </span>
        ))}
      </div>
      <details className="mt-2 text-sm">
        <summary className="cursor-pointer py-1 text-xs font-semibold" style={{ color: 'var(--color-link)' }}>Show as a table</summary>
        <table className="w-full mt-1">
          <caption className="sr-only">{name}</caption>
          <thead><tr className="text-left"><th scope="col" className="py-1">{heading}</th><th scope="col" className="py-1 text-right">Visits</th></tr></thead>
          <tbody>
            {bars.map(b => (
              <tr key={b.label} style={{ borderTop: '1px solid var(--color-sage-border)' }}>
                <td className="py-1">{b.label}</td><td className="py-1 text-right font-tabular">{b.value}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  )
}

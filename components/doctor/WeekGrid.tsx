'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { addMinutes, format, isSameDay, parseISO, startOfDay } from 'date-fns'
import { hoursShown, lanes, spanOnDay, type Span } from '@/lib/calendarGrid'
import { formatBlockRangeForDay } from '@/lib/slots'

export interface GridVisit { id: string; startTime: string; endTime: string }
export interface GridBlock { id: string; startTime: string; endTime: string; reason?: string | null }

const HOUR = 88           // height of an hour in px: a 15-minute visit fits one line of text
const MIN_CARD = 15       // minutes; a shorter visit is still drawn this tall
const px = (minutes: number) => (minutes / 60) * HOUR

/** Seven days side by side with a time scale, so gaps and the length of each visit can be seen. */
export function WeekGrid<V extends GridVisit>({ days, visits, blocks, visitStyle, renderVisit }: {
  days: Date[]
  visits: V[]
  blocks: GridBlock[]
  visitStyle: (visit: V) => React.CSSProperties
  /** `compact`: there is only room for one line. */
  renderVisit: (visit: V, compact: boolean) => React.ReactNode
}) {
  const scroller = useRef<HTMLDivElement>(null)
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000)
    return () => clearInterval(timer)
  }, [])

  const onDay = <T extends GridVisit>(items: T[], day: Date) => items.flatMap(item => {
    const span = spanOnDay(parseISO(item.startTime), parseISO(item.endTime), startOfDay(day))
    return span ? [{ item, span }] : []
  })
  const columns = days.map(day => ({ day, visits: onDay(visits, day), blocks: onDay(blocks, day) }))
  const spans = (key: 'visits' | 'blocks'): Span[] => columns.flatMap(c => c[key].map(x => x.span))
  const { first, last } = hoursShown(spans('visits'), spans('blocks'))
  const hours = Array.from({ length: last - first }, (_, i) => first + i)
  const top = (minutes: number) => px(minutes - first * 60)
  const height = px((last - first) * 60)
  const clip = (s: Span): Span => ({ from: Math.max(s.from, first * 60), to: Math.min(s.to, last * 60) })

  const nowMinutes = spanOnDay(now, addMinutes(now, 1), startOfDay(now))?.from ?? 0
  const nowShown = nowMinutes >= first * 60 && nowMinutes <= last * 60

  // Open at the present time when today is on screen, otherwise at the first visit.
  const firstVisit = Math.min(...spans('visits').map(s => s.from))
  const weekKey = days[0].getTime()
  useEffect(() => {
    const el = scroller.current
    if (!el) return
    const target = days.some(d => isSameDay(d, new Date())) && nowShown ? nowMinutes : firstVisit
    el.scrollTop = Number.isFinite(target) ? Math.max(0, top(target) - HOUR) : 0
    // Only when another week is shown: the page must not move while the doctor is reading it.
  }, [weekKey])

  return (
    // Focusable so that it can be scrolled with the keyboard.
    // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
    <div ref={scroller} className="card week-grid" role="region" aria-label="Week, by time of day" tabIndex={0}>
      <div className="week-grid-inner">
        <div className="week-grid-head">
          <div className="week-grid-gutter" />
          {columns.map(({ day, visits: v, blocks: b }) => {
            const today = isSameDay(day, now)
            return (
              <div key={day.toISOString()} className="week-grid-day" data-today={today || undefined}>
                <p className="text-xs font-medium" style={{ color: 'var(--color-sage)' }}>{format(day, 'EEE')}</p>
                <p className="week-grid-date font-tabular"><span className="sr-only">{today ? 'Today, ' : ''}</span>{format(day, 'd')}</p>
                <p className="text-xs" style={{ color: 'var(--color-sage)' }}>
                  {v.length > 0 ? `${v.length} visit${v.length === 1 ? '' : 's'}` : b.length > 0 ? 'Blocked' : 'Free'}
                </p>
              </div>
            )
          })}
        </div>

        <div className="relative flex" style={{ height }}>
          <div className="week-grid-gutter" aria-hidden="true">
            {hours.map(h => <span key={h} className="week-grid-hour font-tabular" style={{ top: top(h * 60) }}>{format(new Date(2000, 0, 1, h), 'h a')}</span>)}
          </div>
          {columns.map(({ day, visits: dayVisits, blocks: dayBlocks }) => {
            const today = isSameDay(day, now)
            const place = lanes(dayVisits.map(v => v.span), MIN_CARD)
            return (
              <div key={day.toISOString()} className="week-grid-column" data-today={today || undefined} role="group" aria-label={format(day, 'EEEE d MMMM')}
                style={{ backgroundSize: `100% ${HOUR}px` }}>
                {dayBlocks.map(({ item, span }) => {
                  const s = clip(span)
                  if (s.to <= s.from) return null
                  const range = formatBlockRangeForDay({ startTime: parseISO(item.startTime), endTime: parseISO(item.endTime) }, day)
                  return (
                    <Link key={item.id} href="/doctor/blocked-slots" className="week-grid-block" title={`${item.reason || 'Blocked'}, ${range}`}
                      style={{ top: top(s.from), height: Math.max(px(s.to - s.from), px(MIN_CARD)) }}>
                      <span className="block truncate font-semibold">{item.reason || 'Blocked'}</span>
                      <span className="block truncate">{range}</span>
                    </Link>
                  )
                })}
                {dayVisits.map(({ item, span }, i) => {
                  const minutes = Math.max(span.to - span.from, MIN_CARD)
                  const { lane, of } = place[i]
                  return (
                    <Link key={item.id} href={`/doctor/appointments/${item.id}`} className="week-grid-visit"
                      style={{ ...visitStyle(item), top: top(span.from), height: px(minutes) - 2, left: `calc(${(lane / of) * 100}% + 2px)`, width: `calc(${100 / of}% - 4px)` }}>
                      {renderVisit(item, minutes < 30)}
                    </Link>
                  )
                })}
                {today && nowShown && <div className="week-grid-now" aria-hidden="true" style={{ top: top(nowMinutes) }} />}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

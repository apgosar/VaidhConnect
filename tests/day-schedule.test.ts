import { describe, it, expect } from 'vitest'
import { daySchedule, upNext } from '@/lib/daySchedule'
import { hoursShown, lanes, spanOnDay } from '@/lib/calendarGrid'

const at = (hhmm: string) => new Date(`2026-12-23T${hhmm}:00+05:30`)
const visit = (id: string, from: string, to: string, status = 'BOOKED') => ({ id, status, startTime: at(from), endTime: at(to) })
const stages = (visits: ReturnType<typeof visit>[], now: string) => Object.fromEntries(daySchedule(visits, at(now)).map(v => [v.id, v.stage]))

describe('today as a timeline', () => {
  const day = [
    visit('later', '12:00', '12:15'), visit('done', '09:00', '09:15', 'COMPLETED'), visit('missed', '09:30', '09:45'), visit('absent', '09:45', '10:00', 'NO_SHOW'),
    visit('current', '10:00', '10:30'), visit('next', '11:00', '11:15'), visit('gone', '11:30', '11:45', 'CANCELLED'),
  ]
  it('says where each visit stands, in time order, without the cancelled ones', () => {
    expect(daySchedule(day, at('10:10')).map(v => v.id)).toEqual(['done', 'missed', 'absent', 'current', 'next', 'later'])
    expect(stages(day, '10:10')).toEqual({ done: 'done', missed: 'overdue', absent: 'no-show', current: 'now', next: 'next', later: 'booked' })
  })
  it('puts the visit on now first, then the next one, then nothing', () => {
    expect(upNext(daySchedule(day, at('10:10')))?.id).toBe('current')
    expect(upNext(daySchedule(day, at('10:40')))?.id).toBe('next')
    expect(upNext(daySchedule(day, at('18:00')))).toBeUndefined()
  })
  it('moves on when a visit is finished early', () => {
    expect(upNext(daySchedule([visit('a', '10:00', '10:30', 'COMPLETED'), visit('b', '10:30', '11:00')], at('10:10')))?.id).toBe('b')
  })
})

describe('the calendar week grid', () => {
  const midnight = at('00:00')
  it('cuts a period to the day it is drawn on', () => {
    expect(spanOnDay(at('10:00'), at('10:30'), midnight)).toEqual({ from: 600, to: 630 })
    expect(spanOnDay(new Date('2026-12-22T22:00:00+05:30'), at('08:00'), midnight)).toEqual({ from: 0, to: 480 })
    expect(spanOnDay(new Date('2026-12-22T10:00:00+05:30'), midnight, midnight)).toBeNull()
  })
  it('shows 9 to 6, stretched for early or late visits and short blocks but not for a holiday', () => {
    expect(hoursShown([], [])).toEqual({ first: 9, last: 18 })
    expect(hoursShown([{ from: 450, to: 465 }], [{ from: 1140, to: 1230 }])).toEqual({ first: 7, last: 21 })
    expect(hoursShown([], [{ from: 0, to: 1440 }])).toEqual({ first: 9, last: 18 })
  })
  it('puts overlapping visits side by side and gives the others the full width', () => {
    expect(lanes([{ from: 600, to: 660 }, { from: 630, to: 645 }, { from: 645, to: 660 }, { from: 660, to: 690 }]))
      .toEqual([{ lane: 0, of: 2 }, { lane: 1, of: 2 }, { lane: 1, of: 2 }, { lane: 0, of: 1 }])
    expect(lanes([])).toEqual([])
  })
  it('does not let very short visits cover each other', () => {
    expect(lanes([{ from: 600, to: 605 }, { from: 605, to: 610 }], 15).map(l => l.lane)).toEqual([0, 1])
  })
})

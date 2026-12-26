/** Works out where things go on the calendar's week grid. All times are minutes from midnight of the column's day. */
const DAY = 24 * 60

export interface Span { from: number; to: number }

/** The part of start–end that falls on the day beginning at `dayStart`, or null when none of it does. */
export function spanOnDay(start: Date, end: Date, dayStart: Date): Span | null {
  const minutes = (d: Date) => (d.getTime() - dayStart.getTime()) / 60_000
  const from = Math.max(0, minutes(start)), to = Math.min(DAY, minutes(end))
  return to > from ? { from, to } : null
}

/**
 * The hours the grid shows, as whole hours: 9 AM to 6 PM, stretched to fit every visit and every short block. A block of
 * half a day or more (a holiday) does not stretch it; it simply fills the hours shown.
 */
export function hoursShown(visits: Span[], blocks: Span[]): { first: number; last: number } {
  const fit = [...visits, ...blocks.filter(b => b.to - b.from < DAY / 2)]
  return {
    first: Math.floor(Math.min(9 * 60, ...fit.map(s => s.from)) / 60),
    last: Math.ceil(Math.max(18 * 60, ...fit.map(s => s.to)) / 60),
  }
}

/**
 * Puts visits that overlap side by side. Returns each one's lane and how many lanes its group needs, in the order given.
 * `minLength` is the shortest a card is drawn, so two very short visits in a row do not cover each other.
 */
export function lanes(spans: Span[], minLength = 0): Array<{ lane: number; of: number }> {
  const result = spans.map(() => ({ lane: 0, of: 1 }))
  const order = spans.map((_, i) => i).sort((a, b) => spans[a].from - spans[b].from || spans[b].to - spans[a].to)
  let group: number[] = [], laneEnds: number[] = [], groupEnd = -1
  const close = () => { for (const i of group) result[i].of = laneEnds.length }
  for (const i of order) {
    const { from } = spans[i], to = Math.max(spans[i].to, from + minLength)
    if (from >= groupEnd) { close(); group = []; laneEnds = [] }
    const free = laneEnds.findIndex(end => end <= from)
    const lane = free === -1 ? laneEnds.length : free
    laneEnds[lane] = to
    result[i].lane = lane
    group.push(i)
    groupEnd = Math.max(groupEnd, to)
  }
  close()
  return result
}

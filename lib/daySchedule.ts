/**
 * Where each of today's visits stands, for the dashboard timeline:
 *   done      completed
 *   no-show   the patient did not come
 *   now       booked, and its time is on
 *   next      the first booked visit still ahead
 *   booked    booked for later
 *   overdue   its time has passed but nobody marked it done
 */
export type VisitStage = 'done' | 'no-show' | 'now' | 'next' | 'booked' | 'overdue'

export interface DayVisit { status: string; startTime: Date; endTime?: Date | null }

/** Today's visits in time order with their stage. Cancelled visits are left out. */
export function daySchedule<V extends DayVisit>(visits: V[], now: Date): Array<V & { stage: VisitStage }> {
  const listed = visits.filter(v => v.status !== 'CANCELLED').sort((a, b) => a.startTime.getTime() - b.startTime.getTime())
  const next = listed.find(v => v.status === 'BOOKED' && v.startTime > now)
  const stageOf = (v: V): VisitStage => {
    if (v.status === 'COMPLETED') return 'done'
    if (v.status === 'NO_SHOW') return 'no-show'
    if (v.startTime > now) return v === next ? 'next' : 'booked'
    return v.endTime && v.endTime > now ? 'now' : 'overdue'
  }
  return listed.map(v => ({ ...v, stage: stageOf(v) }))
}

/** The visit to put in front of the doctor: the one on now, else the next one. */
export const upNext = <V extends { stage: VisitStage }>(schedule: V[]): V | undefined =>
  schedule.find(v => v.stage === 'now') ?? schedule.find(v => v.stage === 'next')

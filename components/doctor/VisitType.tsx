import { Building2, House, Stethoscope, Video } from 'lucide-react'
import { Chip } from '@/components/ui/Chip'
import { visitKind, type VisitKind } from '@/lib/insights'
import { consultationLabel } from '@/lib/rxSettings'

type Visit = { consultationType?: string | null; visitType?: string | null }

// Phone and home visits are recorded as such (Quick prescription), so a booking that says nothing is at the clinic.
const ICON: Record<VisitKind, typeof House> = { clinic: Building2, unrecorded: Building2, home: House, tele: Video, other: Stethoscope }

/** "At clinic", "Home visit" and so on, in the clinic's own words. */
export const visitTypeLabel = (visit: Visit): string => consultationLabel(visit) || 'At clinic'

/** The symbol for the type of visit. `decorative` when the type is also written next to it. */
export function VisitTypeIcon({ visit, size, decorative }: { visit: Visit; size: number; decorative?: boolean }) {
  const Icon = ICON[visitKind(visit)]
  if (decorative) return <Icon size={size} aria-hidden="true" className="shrink-0" />
  const label = visitTypeLabel(visit)
  return <span className="inline-flex shrink-0" title={label} role="img" aria-label={label}><Icon size={size} aria-hidden="true" /></span>
}

/** One tap to say what type of visit it is. */
export function VisitTypeChoice({ options, value, onChange, labelledBy }: {
  options: string[]; value: string; onChange: (type: string) => void; labelledBy: string
}) {
  return (
    <div role="group" aria-labelledby={labelledBy} className="flex flex-wrap gap-1.5">
      {options.map(t => (
        <Chip key={t} selected={value === t} onClick={() => { if (value !== t) onChange(t) }} className="gap-1.5 whitespace-normal text-left">
          <VisitTypeIcon visit={{ consultationType: t }} size={14} decorative />{t}
        </Chip>
      ))}
    </div>
  )
}

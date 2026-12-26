import { message } from '@/lib/messages'
import { cx } from './cx'

/** One grey placeholder shape. Size it with classes, e.g. "h-4 w-32". */
export const Skeleton = ({ className }: { className?: string }) => <div className={cx('skeleton', className)} />

/** Announces the wait once; the grey shapes themselves mean nothing to a screen reader. */
function Loading({ label = message('common.loading'), className, children }: { label?: string; className?: string; children: React.ReactNode }) {
  return (
    <div role="status" aria-label={label}>
      <div aria-hidden="true" className={className}>{children}</div>
    </div>
  )
}

const times = (n: number) => Array.from({ length: n }, (_, i) => i)

/** A list of people or visits that is still loading. */
export function SkeletonList({ rows = 5, label, className }: { rows?: number; label?: string; className?: string }) {
  return (
    <Loading label={label} className={cx('card overflow-hidden', className)}>
      {times(rows).map(i => (
        <div key={i} className="flex items-center gap-3 px-5 py-4" style={{ borderTop: i ? '1px solid var(--color-sage-border)' : 'none' }}>
          <Skeleton className="h-9 w-9 shrink-0 !rounded-full" />
          <div className="flex-1 space-y-2"><Skeleton className="h-4 w-2/5" /><Skeleton className="h-3 w-3/5" /></div>
          <Skeleton className="h-4 w-14" />
        </div>
      ))}
    </Loading>
  )
}

/** A form that is still loading: titled cards with fields. */
export function SkeletonForm({ cards = 2, label, className }: { cards?: number; label?: string; className?: string }) {
  return (
    <Loading label={label} className={cx('space-y-5', className)}>
      {times(cards).map(c => (
        <div key={c} className="card p-6 space-y-5">
          <Skeleton className="h-5 w-40" />
          <div className="grid gap-4 sm:grid-cols-2">
            {times(4).map(i => <div key={i} className="space-y-2"><Skeleton className="h-3 w-24" /><Skeleton className="h-11 w-full" /></div>)}
          </div>
        </div>
      ))}
    </Loading>
  )
}

/** A whole page that is still loading: its title, then a list. */
export function SkeletonPage({ label }: { label?: string }) {
  return (
    <Loading label={label} className="space-y-6">
      <div className="space-y-2"><Skeleton className="h-8 w-52" /><Skeleton className="h-4 w-72 max-w-full" /></div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{times(4).map(i => <Skeleton key={i} className="h-16" />)}</div>
      <Skeleton className="h-80" />
    </Loading>
  )
}

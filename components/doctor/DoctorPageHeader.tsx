import { cx } from '@/components/ui/cx'

/**
 * The top of every page in the doctor portal: title on the left, the page's buttons on the right. `leading` goes
 * before the title (a back button, a picture) and `badge` beside it (a count). The patient pages use ui/PageHeader.
 */
export function DoctorPageHeader({ title, subtitle, badge, leading, actions, children, className }: {
  title: React.ReactNode
  subtitle?: React.ReactNode
  badge?: React.ReactNode
  leading?: React.ReactNode
  actions?: React.ReactNode
  /** Anything that belongs under the title, e.g. the patient's contact buttons. */
  children?: React.ReactNode
  className?: string
}) {
  return (
    <header className={cx('flex flex-wrap items-start justify-between gap-x-4 gap-y-3', className)}>
      <div className="flex min-w-0 items-start gap-3">
        {leading}
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <h1 className="page-title">{title}</h1>
            {badge}
          </div>
          {subtitle && <p className="mt-0.5 text-sm" style={{ color: 'var(--color-sage)' }}>{subtitle}</p>}
          {children}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  )
}

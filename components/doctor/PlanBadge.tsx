import { cx } from '@/components/ui/cx'
import { PLAN_COLORS, type PatientPlan } from '@/lib/patientPlans'

/** The plan's short code (e.g. HHP) in the plan's colour. Always text, so it never depends on colour alone; nothing for a normal patient. */
export function PlanBadge({ plan, className }: { plan?: PatientPlan | null; className?: string }) {
  if (!plan) return null
  return (
    <span title={plan.name} className={cx('inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-xs font-bold leading-none tracking-wide text-white', className)}
      style={{ background: PLAN_COLORS[plan.color].solid }}>
      {plan.code}
    </span>
  )
}

/** A calendar card for a plan patient: tinted, with a thick left edge in the plan's colour. */
export const planCardStyle = (plan: PatientPlan): React.CSSProperties => {
  const { solid, tint } = PLAN_COLORS[plan.color]
  return { background: tint, border: `1px solid ${solid}`, boxShadow: `inset 4px 0 0 ${solid}`, color: 'var(--color-charcoal)' }
}

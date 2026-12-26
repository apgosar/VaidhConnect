'use client'

import { useId } from 'react'
import { PLAN_COLORS } from '@/lib/patientPlans'
import { usePatientPlans } from '@/components/doctor/usePatientPlans'

/**
 * Marks a patient as being on one of the clinic's plans, or none. Shows nothing at all for a clinic that
 * has not set up any plans (Settings → Patient Plans). `value` is the plan's id, or empty for no plan.
 */
export function PlanField({ value, onChange, hint }: { value: string; onChange: (next: string) => void; hint?: string }) {
  const plans = usePatientPlans()
  const name = useId()
  if (plans.length === 0) return null

  const options = [{ id: '', text: 'No plan', title: 'Normal patient', solid: 'var(--color-charcoal-mid)' },
    ...plans.map(p => ({ id: p.id, text: p.code, title: p.name, solid: PLAN_COLORS[p.color].solid as string }))]
  return (
    <fieldset className="form-group min-w-0">
      <legend className="form-label">Patient plan</legend>
      <div className="flex flex-wrap gap-2">
        {options.map(o => {
          const on = value === o.id
          return (
            <label key={o.id} title={o.title} className="relative flex cursor-pointer items-center justify-center rounded-lg border px-4 text-sm font-medium transition-colors focus-within:ring-2 focus-within:ring-brand/40"
              style={{ minHeight: 44, borderColor: o.solid, background: on ? o.solid : 'white', color: on ? 'white' : o.solid }}>
              <input type="radio" name={name} value={o.id} checked={on} onChange={() => onChange(o.id)} className="sr-only"
                aria-label={o.id ? `${o.text}, ${o.title}` : o.text} />
              {o.text}
            </label>
          )
        })}
      </div>
      {hint && <p className="text-xs mt-1" style={{ color: 'var(--color-sage)' }}>{hint}</p>}
    </fieldset>
  )
}

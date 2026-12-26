'use client'

import { Plus, Trash2 } from 'lucide-react'
import { MAX_PATIENT_PLANS, MAX_PLAN_CODE_LENGTH, MAX_PLAN_NAME_LENGTH, PLAN_COLORS, PLAN_COLOR_KEYS, type PatientPlan } from '@/lib/patientPlans'
import { Section } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { SelectField, TextField } from '@/components/ui/Field'
import { PlanBadge } from '@/components/doctor/PlanBadge'

const newId = () => `plan-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`

/**
 * Settings → Patient Plans: the membership plans a patient can be marked with (name, short code, colour).
 * Saved with the rest of the settings through `onChange`.
 */
export function PatientPlansSection({ value, onChange }: { value?: PatientPlan[]; onChange: (next: PatientPlan[]) => void }) {
  const plans = value ?? []
  const patch = (id: string, change: Partial<PatientPlan>) => onChange(plans.map(p => (p.id === id ? { ...p, ...change } : p)))
  const add = () => {
    const color = PLAN_COLOR_KEYS.find(c => !plans.some(p => p.color === c)) ?? PLAN_COLOR_KEYS[0]
    onChange([...plans, { id: newId(), name: '', code: '', color }])
  }

  return (
    <Section title="Patient Plans" description="Plans or memberships your patients can be on, such as a Happy Health Plan (HHP). Mark a patient when booking or in Edit patient; the colour then shows on your calendar, and the short code on your patient list and WhatsApp schedule.">
      {plans.length === 0 && <p className="text-sm text-slate-500">No plans yet. Add your first below.</p>}
      <ul className="space-y-3">
        {plans.map((p, i) => (
          <li key={p.id} className="rounded-xl border border-slate-200 p-3 space-y-3">
            <div className="grid gap-3 sm:grid-cols-[2fr_1fr_1fr]">
              <TextField label="Plan name" value={p.name} maxLength={MAX_PLAN_NAME_LENGTH} placeholder="e.g. Happy Health Plan" onChange={e => patch(p.id, { name: e.target.value })} />
              <TextField label="Short code" value={p.code} maxLength={MAX_PLAN_CODE_LENGTH} placeholder="e.g. HHP" onChange={e => patch(p.id, { code: e.target.value })} />
              <SelectField label="Colour" value={p.color} onChange={e => patch(p.id, { color: e.target.value as PatientPlan['color'] })}>
                {PLAN_COLOR_KEYS.map(c => <option key={c} value={c}>{PLAN_COLORS[c].label}</option>)}
              </SelectField>
            </div>
            <div className="flex items-center justify-between gap-2">
              <p className="flex items-center gap-2 text-sm text-slate-600">Looks like {p.code.trim() ? <PlanBadge plan={p} /> : '…'}</p>
              <Button variant="ghost" size="sm" onClick={() => onChange(plans.filter(x => x.id !== p.id))} aria-label={`Remove plan ${p.name.trim() || i + 1}`}>
                <Trash2 size={14} aria-hidden="true" /> Remove
              </Button>
            </div>
          </li>
        ))}
      </ul>
      <Button variant="outline" onClick={add} disabled={plans.length >= MAX_PATIENT_PLANS}><Plus size={16} aria-hidden="true" /> Add plan</Button>
      <p className="text-xs text-slate-500">If you remove a plan, its patients show as normal patients. Remember to press Save All Settings below.</p>
    </Section>
  )
}

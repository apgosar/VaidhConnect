'use client'

import { useState } from 'react'
import { Plus, RotateCcw, X } from 'lucide-react'
import { DEFAULT_CONSULTATION_TYPES, MAX_CONSULTATION_TYPES, MAX_CONSULTATION_TYPE_LENGTH, rxSettingsOrDefault, type RxSettings } from '@/lib/rxSettings'
import { Section } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Switch } from '@/components/ui/Switch'
import { TextField } from '@/components/ui/Field'

const FIELDS = [
  ['vitals', 'Vitals', 'Pulse, BP, SpO2, RR and temperature.'],
  ['history', 'History', 'Past illnesses, surgeries, allergies and so on.'],
  ['investigationsDone', 'Investigations Done', 'Tests the patient has already had, with their results.'],
  ['consultationType', 'Consultation Type', 'How the patient was seen. Printed on the prescription. You choose the options below.'],
] as const

/**
 * Settings → Prescription Fields: turns the optional fields of a prescription on or off and sets the
 * consultation types to choose from. Saved with the rest of the settings through `onChange`.
 */
export function RxFieldsSection({ value, onChange }: { value?: Partial<RxSettings>; onChange: (next: RxSettings) => void }) {
  const [draft, setDraft] = useState('')
  const settings = rxSettingsOrDefault(value)
  const types = settings.consultationTypes

  const add = () => {
    const t = draft.trim().replace(/\s+/g, ' ')
    if (!t || types.some(x => x.toLowerCase() === t.toLowerCase()) || types.length >= MAX_CONSULTATION_TYPES) return
    onChange({ ...settings, consultationTypes: [...types, t] })
    setDraft('')
  }

  return (
    <Section title="Prescription Fields" description="Choose which optional fields appear when you write a prescription or a quick prescription. History, vitals and investigations done start closed and open with a tap; whatever you fill in is printed on the prescription.">
      {FIELDS.map(([key, label, hint]) => (
        <label key={key} className="flex items-center gap-3 cursor-pointer">
          <Switch checked={settings[key]} onChange={next => onChange({ ...settings, [key]: next })} />
          <span>
            <span className="block font-medium text-slate-700">{label}</span>
            <span className="block text-xs text-slate-500 mt-0.5">{hint}</span>
          </span>
        </label>
      ))}

      {settings.consultationType && (
        <div className="space-y-3 border-t border-slate-100 pt-4">
          <p className="form-label mb-0">Consultation type options</p>
          {types.length === 0 && <p className="text-sm text-red-600">Add at least one option, or turn Consultation Type off.</p>}
          <ul className="flex flex-wrap gap-2">
            {types.map(t => (
              <li key={t} className="inline-flex max-w-full items-center gap-1 rounded-full border border-slate-300 bg-white py-1 pl-3 pr-1 text-sm text-slate-700">
                <span className="[overflow-wrap:anywhere]">{t}</span>
                <button type="button" onClick={() => onChange({ ...settings, consultationTypes: types.filter(x => x !== t) })} aria-label={`Remove consultation type: ${t}`}
                  className="flex shrink-0 items-center justify-center rounded-full text-slate-500 hover:text-red-600" style={{ width: 32, height: 32 }}>
                  <X size={14} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
          <div className="flex items-end gap-2">
            <div className="flex-1 min-w-0">
              <TextField label="Add consultation type" value={draft} maxLength={MAX_CONSULTATION_TYPE_LENGTH} placeholder="e.g. Hospital visit"
                onChange={e => setDraft(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add() } }} />
            </div>
            <Button variant="outline" onClick={add} disabled={!draft.trim() || types.length >= MAX_CONSULTATION_TYPES} className="shrink-0">
              <Plus size={16} aria-hidden="true" /> Add
            </Button>
          </div>
          <Button variant="ghost" size="sm" onClick={() => onChange({ ...settings, consultationTypes: [...DEFAULT_CONSULTATION_TYPES] })}>
            <RotateCcw size={14} aria-hidden="true" /> Use the usual three
          </Button>
        </div>
      )}
      <p className="text-xs text-slate-500">Remember to press Save All Settings below.</p>
    </Section>
  )
}

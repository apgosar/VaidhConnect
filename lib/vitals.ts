/** The vital signs a prescription can record, in the order they are shown and printed. */
export const VITALS = [
  { key: 'pulse', label: 'Pulse', unit: '/min', placeholder: '76' },
  { key: 'bp', label: 'BP', unit: 'mmHg', placeholder: '120/80' },
  { key: 'spo2', label: 'SpO2', unit: '%', placeholder: '98' },
  { key: 'rr', label: 'RR', unit: '/min', placeholder: '16' },
  { key: 'temperature', label: 'Temperature', unit: '°F', placeholder: '98.6' },
] as const

export type VitalKey = typeof VITALS[number]['key']
export type Vitals = Record<VitalKey, string>
/** As it arrives or is stored: any of them may be missing or null. */
export type VitalsInput = Partial<Record<VitalKey, string | null>>
export const MAX_VITAL_LENGTH = 20

export const emptyVitals = (): Vitals => ({ pulse: '', bp: '', spo2: '', rr: '', temperature: '' })

/** Any stored or received shape as a full, trimmed set. Null when nothing was measured. */
export function cleanVitals(input?: VitalsInput | null): Vitals | null {
  const out = emptyVitals()
  for (const { key } of VITALS) out[key] = input?.[key]?.trim() ?? ''
  return Object.values(out).some(Boolean) ? out : null
}

/** Only what was measured, as label and value ("BP", "120/80 mmHg"). A value typed with its own words or unit is left as it is. */
export function vitalsRows(input?: VitalsInput | null): { label: string; value: string }[] {
  const v = cleanVitals(input)
  if (!v) return []
  return VITALS.filter(({ key }) => v[key]).map(({ key, label, unit }) =>
    ({ label, value: /^[\d./\s-]+$/.test(v[key]) ? `${v[key]} ${unit}` : v[key] }))
}

/** The same on one line, e.g. "Pulse 76 /min, BP 120/80 mmHg". */
export const vitalsText = (input?: VitalsInput | null) => vitalsRows(input).map(r => `${r.label} ${r.value}`).join(', ')

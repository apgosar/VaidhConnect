'use client'

import { useEffect, useState } from 'react'
import { adviceOptionsOrDefault } from '@/lib/advice'
import { rxSettingsOrDefault, type RxSettings } from '@/lib/rxSettings'

/**
 * What the clinic has set up for its prescriptions: the advice to tick and which optional fields are used.
 * `settings` is null until it has loaded, so a field that is turned off never flashes up.
 */
export function useRxOptions(): { advice: string[]; settings: RxSettings | null } {
  const [advice, setAdvice] = useState<string[]>([])
  const [settings, setSettings] = useState<RxSettings | null>(null)
  useEffect(() => {
    let live = true
    fetch('/api/doctor/profile')
      .then(r => (r.ok ? r.json() : null))
      .then(d => {
        if (!live) return
        if (d?.doctor) setAdvice(adviceOptionsOrDefault(d.doctor.adviceOptions))
        setSettings(rxSettingsOrDefault(d?.doctor?.rxSettings))
      })
      // the form works without the clinic's setup; every field is offered rather than none
      .catch(() => { if (live) setSettings(rxSettingsOrDefault(null)) })
    return () => { live = false }
  }, [])
  return { advice, settings }
}

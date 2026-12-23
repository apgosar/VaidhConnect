'use client'

import { useEffect, useState } from 'react'
import { patientPlansOf, type PatientPlan } from '@/lib/patientPlans'

/** The plans the clinic has set up; empty until loaded, and for a clinic that has none. */
export function usePatientPlans(): PatientPlan[] {
  const [plans, setPlans] = useState<PatientPlan[]>([])
  useEffect(() => {
    let live = true
    fetch('/api/doctor/profile')
      .then(r => (r.ok ? r.json() : null))
      .then(d => { if (live) setPlans(patientPlansOf(d?.doctor)) })
      .catch(() => { /* everything else on the screen works without the plans */ })
    return () => { live = false }
  }, [])
  return plans
}

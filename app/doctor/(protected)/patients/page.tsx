import { getSession } from '@/lib/auth/session'
import { can } from '@/lib/auth/access'
import PatientsClient from './PatientsClient'

export const dynamic = 'force-dynamic'

export default async function PatientsPage() {
  const session = await getSession()
  return <PatientsClient canPrescribe={can(session?.role, 'prescriptions:manage')} />
}

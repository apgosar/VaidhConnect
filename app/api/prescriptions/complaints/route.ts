import { featureGate } from '@/lib/tenant/features'
import { getTenant } from '@/lib/tenant/resolve'
import { tenantDb } from '@/lib/db/tenant'
import { getSession } from '@/lib/auth/session'
import { forbid } from '@/lib/auth/access'
import { readComplaintCatalog } from '@/lib/modules/complaintCatalog'
import { apiError } from '@/lib/errors'

export const dynamic = 'force-dynamic'

// GET /api/prescriptions/complaints — the chief complaints saved at this clinic, most used first, and the treatments
// prescribed for them, newest first. The form fetches this once and matches against it as the doctor types.
export async function GET() {
  try {
    const tenant = await getTenant()
    if (!tenant) return apiError('CLINIC_NOT_FOUND')
    const gated = featureGate(tenant, 'prescriptions')
    if (gated) return gated
    const session = await getSession()
    if (!session?.uid) return apiError('UNAUTHORIZED')
    const denied = forbid(session, 'prescriptions:manage')
    if (denied) return denied

    return Response.json(await readComplaintCatalog(tenantDb(tenant)))
  } catch (error) {
    console.error('[complaint-suggest]', error)
    return apiError('SERVER_ERROR')
  }
}

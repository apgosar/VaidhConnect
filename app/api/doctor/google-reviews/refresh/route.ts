import { getTenant } from '@/lib/tenant/resolve'
import { tenantDb } from '@/lib/db/tenant'
import { getSession } from '@/lib/auth/session'
import { forbid } from '@/lib/auth/access'
import { apiError } from '@/lib/errors'
import { fetchGoogleReviewsFromApi, isGooglePlacesConfigured } from '@/lib/googleReviews'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  try {
    const tenant = await getTenant()
    if (!tenant) return apiError('CLINIC_NOT_FOUND')
    const session = await getSession()
    if (!session?.uid) return apiError('UNAUTHORIZED')
    const denied = forbid(session, 'settings:manage')
    if (denied) return denied

    if (!isGooglePlacesConfigured()) {
      return Response.json(
        { error: 'Google Places API key is not configured on the server.' },
        { status: 503 }
      )
    }

    const body = await request.json().catch(() => ({}))
    const placeId = typeof body?.placeId === 'string' ? body.placeId.trim() : ''
    if (!placeId) {
      return Response.json({ error: 'Google Place ID is required.' }, { status: 400 })
    }

    const data = await fetchGoogleReviewsFromApi(placeId)
    await tenantDb(tenant).col('cache').doc('google_reviews').set(data)

    return Response.json({ reviews: data })
  } catch (error: any) {
    console.error('[google-reviews-refresh]', error)
    return Response.json(
      { error: error?.message || 'Could not fetch Google reviews.' },
      { status: 500 }
    )
  }
}

import { NextRequest } from 'next/server'
import { getTenant } from '@/lib/tenant/resolve'
import { getSession } from '@/lib/auth/session'
import { forbid } from '@/lib/auth/access'
import { apiError } from '@/lib/errors'
import { searchGooglePlaces, isGooglePlacesConfigured } from '@/lib/googleReviews'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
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

    const q = (request.nextUrl.searchParams.get('q') ?? '').trim()
    if (q.length < 2) {
      return Response.json({ places: [] })
    }

    const places = await searchGooglePlaces(q)
    return Response.json({ places })
  } catch (error: any) {
    console.error('[google-reviews-search]', error)
    return Response.json(
      { error: error?.message || 'Could not search Google Places.' },
      { status: 500 }
    )
  }
}

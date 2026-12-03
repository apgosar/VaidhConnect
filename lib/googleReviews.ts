import { tenantDb } from '@/lib/db/tenant'
import type { Tenant } from '@/lib/tenant/types'

export interface GoogleReviewItem {
  authorName: string
  authorPhotoUrl: string | null
  rating: number
  text: string
  relativeTime: string
  publishTime: string | null
}

export interface GoogleReviewsData {
  placeId: string
  displayName: string | null
  rating: number | null
  userRatingCount: number
  reviewsUrl: string
  writeReviewUrl: string
  reviews: GoogleReviewItem[]
  fetchedAt: string
}

export interface GooglePlaceCandidate {
  placeId: string
  displayName: string
  formattedAddress: string
  rating: number | null
  userRatingCount: number
}

const CACHE_TTL_MS = 12 * 60 * 60 * 1000 // 12 hours
const PLACES_API_BASE = 'https://places.googleapis.com/v1'

export function isGooglePlacesConfigured(): boolean {
  return Boolean(process.env.GOOGLE_PLACES_API_KEY?.trim())
}

export function buildWriteReviewUrl(placeId: string): string {
  return `https://search.google.com/local/writereview?placeid=${encodeURIComponent(placeId)}`
}

export function buildAllReviewsUrl(placeId: string, googleMapsUri?: string | null): string {
  if (googleMapsUri && /^https?:\/\//i.test(googleMapsUri)) {
    return googleMapsUri
  }
  return `https://search.google.com/local/reviews?placeid=${encodeURIComponent(placeId)}`
}

/**
 * Search Google Places (New) by clinic name / address so doctors can pick their clinic
 * without needing to look up a Place ID manually.
 */
export async function searchGooglePlaces(query: string): Promise<GooglePlaceCandidate[]> {
  const apiKey = process.env.GOOGLE_PLACES_API_KEY?.trim()
  if (!apiKey) {
    throw new Error('GOOGLE_PLACES_API_KEY is not configured on the server.')
  }

  const res = await fetch(`${PLACES_API_BASE}/places:searchText`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': apiKey,
      'X-Goog-FieldMask':
        'places.id,places.displayName,places.formattedAddress,places.rating,places.userRatingCount',
    },
    body: JSON.stringify({
      textQuery: query,
      maxResultCount: 5,
    }),
    cache: 'no-store',
  })

  if (!res.ok) {
    const errText = await res.text().catch(() => '')
    console.error('[google-places-search]', res.status, errText)
    throw new Error('Could not search Google Places. Check API key and Places API (New) status.')
  }

  const data = (await res.json()) as { places?: any[] }
  return (data.places ?? []).map((p) => ({
    placeId: p.id as string,
    displayName: p.displayName?.text ?? 'Unnamed place',
    formattedAddress: p.formattedAddress ?? '',
    rating: typeof p.rating === 'number' ? p.rating : null,
    userRatingCount: typeof p.userRatingCount === 'number' ? p.userRatingCount : 0,
  }))
}

/**
 * Fetch latest place details & reviews directly from Google Places API (New).
 */
export async function fetchGoogleReviewsFromApi(placeId: string): Promise<GoogleReviewsData> {
  const apiKey = process.env.GOOGLE_PLACES_API_KEY?.trim()
  if (!apiKey) {
    throw new Error('GOOGLE_PLACES_API_KEY is not configured on the server.')
  }

  const cleanId = placeId.trim()
  const res = await fetch(`${PLACES_API_BASE}/places/${encodeURIComponent(cleanId)}`, {
    method: 'GET',
    headers: {
      'X-Goog-Api-Key': apiKey,
      'X-Goog-FieldMask': 'id,displayName,rating,userRatingCount,googleMapsUri,reviews',
    },
    cache: 'no-store',
  })

  if (!res.ok) {
    const errText = await res.text().catch(() => '')
    console.error('[google-places-details]', res.status, errText)
    throw new Error('Could not fetch Google reviews for this Place ID.')
  }

  const data = (await res.json()) as any
  const rawReviews: any[] = Array.isArray(data.reviews) ? data.reviews : []

  const reviews: GoogleReviewItem[] = rawReviews
    .map((r) => ({
      authorName: r.authorAttribution?.displayName ?? 'Google User',
      authorPhotoUrl: r.authorAttribution?.photoUri ?? null,
      rating: typeof r.rating === 'number' ? r.rating : 5,
      text: (r.text?.text ?? r.originalText?.text ?? '').trim(),
      relativeTime: r.relativePublishTimeDescription ?? '',
      publishTime: r.publishTime ?? null,
    }))
    .sort((a, b) => {
      const ta = a.publishTime ? new Date(a.publishTime).getTime() : 0
      const tb = b.publishTime ? new Date(b.publishTime).getTime() : 0
      return tb - ta
    })

  return {
    placeId: cleanId,
    displayName: data.displayName?.text ?? null,
    rating: typeof data.rating === 'number' ? data.rating : null,
    userRatingCount: typeof data.userRatingCount === 'number' ? data.userRatingCount : 0,
    reviewsUrl: buildAllReviewsUrl(cleanId, data.googleMapsUri),
    writeReviewUrl: buildWriteReviewUrl(cleanId),
    reviews,
    fetchedAt: new Date().toISOString(),
  }
}

/**
 * Returns cached Google reviews for a clinic (12h TTL in Firestore), refreshing in-place
 * when stale or when `forceRefresh` is true.
 */
export async function getClinicGoogleReviews(
  tenant: Tenant,
  placeId: string,
  options?: { forceRefresh?: boolean }
): Promise<GoogleReviewsData | null> {
  const cleanId = placeId.trim()
  if (!cleanId) return null

  const cacheRef = tenantDb(tenant).col('cache').doc('google_reviews')

  if (!options?.forceRefresh) {
    try {
      const snap = await cacheRef.get()
      if (snap.exists) {
        const cached = snap.data() as GoogleReviewsData | undefined
        if (cached && cached.placeId === cleanId && cached.fetchedAt) {
          const ageMs = Date.now() - new Date(cached.fetchedAt).getTime()
          if (ageMs >= 0 && ageMs < CACHE_TTL_MS) {
            return cached
          }
        }
      }
    } catch (err) {
      console.error('[google-reviews-cache-read]', err)
    }
  }

  if (!isGooglePlacesConfigured()) {
    return null
  }

  try {
    const fresh = await fetchGoogleReviewsFromApi(cleanId)
    await cacheRef.set(fresh).catch((err) => console.error('[google-reviews-cache-write]', err))
    return fresh
  } catch (err) {
    console.error('[google-reviews-fetch]', err)
    // Fall back to stale cache if available so the public page still renders reviews
    try {
      const snap = await cacheRef.get()
      if (snap.exists) {
        const cached = snap.data() as GoogleReviewsData | undefined
        if (cached && cached.placeId === cleanId) return cached
      }
    } catch {
      // ignore
    }
    return null
  }
}

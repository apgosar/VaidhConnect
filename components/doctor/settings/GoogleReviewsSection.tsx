'use client'

import { useState } from 'react'
import { Search, Star, RefreshCw, CheckCircle2, X, MapPin } from 'lucide-react'
import { Switch } from '@/components/ui/Switch'
import type { GooglePlaceCandidate, GoogleReviewsData } from '@/lib/googleReviews'

interface GoogleReviewsSectionProps {
  clinicName: string
  placeId: string | null | undefined
  showReviews: boolean
  onChange: (patch: { googlePlaceId?: string | null; showGoogleReviews?: boolean }) => void
}

export function GoogleReviewsSection({
  clinicName,
  placeId,
  showReviews,
  onChange,
}: GoogleReviewsSectionProps) {
  const [searchQuery, setSearchQuery] = useState('')
  const [searching, setSearching] = useState(false)
  const [candidates, setCandidates] = useState<GooglePlaceCandidate[]>([])
  const [searchError, setSearchError] = useState('')

  const [refreshing, setRefreshing] = useState(false)
  const [preview, setPreview] = useState<GoogleReviewsData | null>(null)
  const [refreshError, setRefreshError] = useState('')

  const handleSearch = async () => {
    const q = searchQuery.trim()
    if (q.length < 2) return
    setSearching(true)
    setSearchError('')
    setCandidates([])
    try {
      const res = await fetch(`/api/doctor/google-reviews/search?q=${encodeURIComponent(q)}`)
      const data = await res.json()
      if (!res.ok) {
        setSearchError(data.error || 'Could not search Google Places.')
        return
      }
      const list = (data.places ?? []) as GooglePlaceCandidate[]
      setCandidates(list)
      if (list.length === 0) {
        setSearchError('No matching Google Business profiles found. Try adding your city or area.')
      }
    } catch {
      setSearchError('Network error while searching Google Places.')
    } finally {
      setSearching(false)
    }
  }

  const handleSelectCandidate = async (candidate: GooglePlaceCandidate) => {
    onChange({ googlePlaceId: candidate.placeId, showGoogleReviews: true })
    setCandidates([])
    setSearchQuery('')
    await fetchPreview(candidate.placeId)
  }

  const fetchPreview = async (idToFetch?: string) => {
    const targetId = (idToFetch ?? placeId ?? '').trim()
    if (!targetId) return
    setRefreshing(true)
    setRefreshError('')
    try {
      const res = await fetch('/api/doctor/google-reviews/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ placeId: targetId }),
      })
      const data = await res.json()
      if (!res.ok) {
        setRefreshError(data.error || 'Could not fetch reviews for this Place ID.')
        setPreview(null)
        return
      }
      setPreview(data.reviews ?? null)
    } catch {
      setRefreshError('Network error while fetching Google reviews.')
    } finally {
      setRefreshing(false)
    }
  }

  return (
    <div className="card p-6 space-y-4">
      <div className="flex items-center justify-between border-b border-slate-100 pb-3">
        <div>
          <h2 className="font-semibold text-slate-800">Google Reviews</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Connect your Google Business Profile to display your latest Google reviews and a 1-tap &ldquo;Write a Review&rdquo; button on your clinic page.
          </p>
        </div>
      </div>

      {/* Show/hide toggle */}
      <div className="flex items-center justify-between gap-4">
        <div>
          <span className="font-medium text-sm text-slate-700">Show Google Reviews on clinic page</span>
          <p className="text-xs text-slate-500">Reviews are refreshed automatically every 12 hours.</p>
        </div>
        <Switch
          checked={showReviews}
          onChange={(checked) => onChange({ showGoogleReviews: checked })}
          label="Show Google Reviews on clinic page"
        />
      </div>

      {/* Find clinic on Google */}
      <div className="form-group pt-2 border-t border-slate-100">
        <label htmlFor="google-place-search" className="form-label">
          Find your clinic on Google
        </label>
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input
              id="google-place-search"
              type="text"
              className="form-input pl-9 text-sm"
              placeholder={`e.g. ${clinicName || 'Your Clinic Name'}, Mumbai`}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  handleSearch()
                }
              }}
            />
          </div>
          <button
            type="button"
            onClick={handleSearch}
            disabled={searching || searchQuery.trim().length < 2}
            className="btn btn-outline btn-sm shrink-0"
          >
            {searching ? 'Searching...' : 'Search'}
          </button>
        </div>
        {searchError && <p className="text-xs text-red-600 mt-1.5">{searchError}</p>}

        {candidates.length > 0 && (
          <div className="mt-2 rounded-lg border border-slate-200 divide-y divide-slate-100 overflow-hidden bg-white">
            {candidates.map((c) => (
              <button
                key={c.placeId}
                type="button"
                onClick={() => handleSelectCandidate(c)}
                className="w-full text-left px-3.5 py-2.5 hover:bg-slate-50 transition-colors flex items-start justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-800 truncate">{c.displayName}</p>
                  {c.formattedAddress && (
                    <p className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                      <MapPin size={11} className="shrink-0" aria-hidden="true" />
                      <span className="truncate">{c.formattedAddress}</span>
                    </p>
                  )}
                </div>
                {c.rating !== null && (
                  <span className="text-xs font-semibold text-amber-600 flex items-center gap-1 shrink-0 mt-0.5">
                    <Star size={12} fill="currentColor" aria-hidden="true" />
                    {c.rating.toFixed(1)} ({c.userRatingCount})
                  </span>
                )}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Connected Place ID */}
      <div className="form-group">
        <label htmlFor="google-place-id" className="form-label">
          Google Place ID
        </label>
        <div className="flex gap-2">
          <input
            id="google-place-id"
            type="text"
            className="form-input text-sm font-mono flex-1"
            placeholder="ChIJ..."
            value={placeId ?? ''}
            onChange={(e) => onChange({ googlePlaceId: e.target.value })}
          />
          {placeId && (
            <>
              <button
                type="button"
                onClick={() => fetchPreview()}
                disabled={refreshing}
                className="btn btn-outline btn-sm shrink-0 flex items-center gap-1.5"
                title="Fetch latest reviews now"
              >
                <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} aria-hidden="true" />
                <span>{refreshing ? 'Fetching...' : 'Refresh'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onChange({ googlePlaceId: null })
                  setPreview(null)
                  setRefreshError('')
                }}
                className="btn btn-ghost btn-sm text-red-600 shrink-0"
                title="Disconnect Google Business Profile"
                aria-label="Clear Place ID"
              >
                <X size={15} />
              </button>
            </>
          )}
        </div>
        <p className="text-xs text-slate-500 mt-1">
          Remember to click <strong>Save Changes</strong> after connecting your Place ID.
        </p>
      </div>

      {refreshError && <p className="text-xs text-red-600">{refreshError}</p>}

      {preview && (
        <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-3.5 py-3 text-xs text-emerald-900 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 size={15} className="text-emerald-700 shrink-0" aria-hidden="true" />
            <span>
              Connected to <strong>{preview.displayName || 'Google Business Profile'}</strong>
              {preview.rating !== null && (
                <> · <strong>{preview.rating.toFixed(1)} ★</strong> ({preview.userRatingCount} reviews)</>
              )}
              {' '}· {preview.reviews.length} latest loaded
            </span>
          </div>
        </div>
      )}
    </div>
  )
}

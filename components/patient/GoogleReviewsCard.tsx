'use client'

import { useState } from 'react'
import { Star, ExternalLink, PenLine } from 'lucide-react'
import type { GoogleReviewsData, GoogleReviewItem } from '@/lib/googleReviews'

function GoogleGIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" className="shrink-0">
      <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47a5.54 5.54 0 0 1-2.4 3.63v3h3.88c2.27-2.09 3.54-5.17 3.54-8.87Z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.07 7.94-2.91l-3.88-3c-1.07.72-2.44 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.28v3.09A12 12 0 0 0 12 24Z" />
      <path fill="#FBBC05" d="M5.28 14.29A7.2 7.2 0 0 1 4.9 12c0-.8.14-1.57.38-2.29V6.62H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.38l4-3.09Z" />
      <path fill="#EA4335" d="M12 4.75c1.76 0 3.34.61 4.59 1.79l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.62l4 3.09C6.23 6.86 8.88 4.75 12 4.75Z" />
    </svg>
  )
}

function StarRow({ rating, size = 14 }: { rating: number; size?: number }) {
  const rounded = Math.round(rating)
  return (
    <div className="inline-flex items-center gap-0.5" aria-label={`${rating} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star
          key={n}
          size={size}
          aria-hidden="true"
          className={n <= rounded ? 'text-amber-400' : 'text-slate-200'}
          fill={n <= rounded ? 'currentColor' : 'none'}
        />
      ))}
    </div>
  )
}

function ReviewRow({ review }: { review: GoogleReviewItem }) {
  const [expanded, setExpanded] = useState(false)
  const [imgError, setImgError] = useState(false)
  const isLong = review.text.length > 180

  return (
    <div
      className="rounded-xl p-4 space-y-2"
      style={{ background: 'var(--color-linen)', border: '1px solid var(--color-sage-border)' }}
    >
      <div className="flex items-center gap-3">
        {review.authorPhotoUrl && !imgError ? (
          <img
            src={review.authorPhotoUrl}
            alt={review.authorName}
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="w-9 h-9 rounded-full object-cover shrink-0 border border-slate-200"
          />
        ) : (
          <div
            className="w-9 h-9 rounded-full flex items-center justify-center text-white font-semibold text-sm shrink-0"
            style={{ background: 'var(--color-forest)' }}
          >
            {review.authorName.charAt(0).toUpperCase()}
          </div>
        )}
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold truncate" style={{ color: 'var(--color-charcoal)' }}>
            {review.authorName}
          </p>
          <div className="flex items-center gap-2 mt-0.5">
            <StarRow rating={review.rating} size={12} />
            {review.relativeTime && (
              <span className="text-xs" style={{ color: 'var(--color-sage)' }}>
                {review.relativeTime}
              </span>
            )}
          </div>
        </div>
      </div>

      {review.text && (
        <div className="text-sm leading-relaxed" style={{ color: 'var(--color-charcoal-mid)' }}>
          <p className={expanded ? 'whitespace-pre-wrap' : 'line-clamp-3'}>
            {review.text}
          </p>
          {isLong && (
            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              className="mt-1 text-xs font-semibold hover:underline"
              style={{ color: 'var(--color-forest)' }}
            >
              {expanded ? 'Show less' : 'Read more'}
            </button>
          )}
        </div>
      )}
    </div>
  )
}

export function GoogleReviewsCard({ data }: { data: GoogleReviewsData }) {
  return (
    <div id="reviews" className="card p-6 space-y-5 animate-fade-in scroll-mt-20">
      {/* Header: Rating Summary + Write a Review CTA */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <GoogleGIcon />
            <h3
              className="font-semibold text-lg"
              style={{ fontFamily: 'var(--font-display)', color: 'var(--color-charcoal)' }}
            >
              Google Reviews
            </h3>
          </div>
          {data.rating !== null && (
            <div className="flex items-center gap-2">
              <span className="text-2xl font-bold font-tabular" style={{ color: 'var(--color-charcoal)' }}>
                {data.rating.toFixed(1)}
              </span>
              <StarRow rating={data.rating} size={16} />
              <span className="text-xs" style={{ color: 'var(--color-sage)' }}>
                ({data.userRatingCount.toLocaleString()} review{data.userRatingCount === 1 ? '' : 's'})
              </span>
            </div>
          )}
        </div>

        <a
          href={data.writeReviewUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="btn btn-primary btn-sm flex items-center gap-1.5 shrink-0"
        >
          <PenLine size={14} aria-hidden="true" />
          <span>Write a Review</span>
        </a>
      </div>

      {/* Latest Reviews */}
      {data.reviews.length > 0 && (
        <div className="space-y-3">
          {data.reviews.map((review, idx) => (
            <ReviewRow key={`${review.authorName}-${review.publishTime ?? idx}`} review={review} />
          ))}
        </div>
      )}

      {/* Footer: See all reviews on Google */}
      <div className="pt-1 text-center">
        <a
          href={data.reviewsUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 text-sm font-medium hover:underline"
          style={{ color: 'var(--color-forest)' }}
        >
          <span>See all reviews on Google</span>
          <ExternalLink size={14} aria-hidden="true" />
        </a>
      </div>
    </div>
  )
}

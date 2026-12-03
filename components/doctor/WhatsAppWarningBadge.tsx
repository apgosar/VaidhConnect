import { AlertTriangle } from 'lucide-react'
import { WHATSAPP_UNDELIVERABLE_LABEL } from '@/lib/whatsappStatus'

interface WhatsAppWarningBadgeProps {
  variant?: 'compact' | 'inline' | 'banner'
  className?: string
}

/**
 * Highlights patients whose WhatsApp messages failed with #131026 (Message Undeliverable).
 * - `compact`: red asterisk + warning icon with tooltip (Calendar, Dashboard, compact rows)
 * - `inline`: red asterisk + short readable label (Patients list cards)
 * - `banner`: full warning box (Patient Detail page)
 */
export function WhatsAppWarningBadge({
  variant = 'compact',
  className = '',
}: WhatsAppWarningBadgeProps) {
  const tooltip = `WhatsApp undeliverable: ${WHATSAPP_UNDELIVERABLE_LABEL}`

  if (variant === 'banner') {
    return (
      <div
        role="alert"
        className={`flex items-start gap-2.5 rounded-lg px-3.5 py-2.5 text-xs ${className}`}
        style={{
          background: 'rgba(181,74,60,0.08)',
          border: '1px solid rgba(181,74,60,0.25)',
          color: '#B54A3C',
        }}
      >
        <AlertTriangle size={15} className="shrink-0 mt-0.5" aria-hidden="true" />
        <div>
          <p className="font-semibold">WhatsApp undeliverable</p>
          <p className="opacity-90 mt-0.5">{WHATSAPP_UNDELIVERABLE_LABEL}</p>
        </div>
      </div>
    )
  }

  if (variant === 'inline') {
    return (
      <span
        className={`inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full ${className}`}
        style={{
          background: 'rgba(181,74,60,0.09)',
          color: '#B54A3C',
          border: '1px solid rgba(181,74,60,0.22)',
        }}
        title={tooltip}
        aria-label={tooltip}
      >
        <AlertTriangle size={11} className="shrink-0" aria-hidden="true" />
        <span>Not on WhatsApp / blocked</span>
      </span>
    )
  }

  return (
    <span
      className={`inline-flex items-center gap-0.5 font-bold text-red-600 shrink-0 ${className}`}
      title={tooltip}
      aria-label={tooltip}
    >
      <span aria-hidden="true">*</span>
      <AlertTriangle size={12} aria-hidden="true" />
    </span>
  )
}

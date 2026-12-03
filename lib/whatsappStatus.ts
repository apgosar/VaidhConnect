import type { TenantDb } from '@/lib/db/tenant'

export const WHATSAPP_UNDELIVERABLE_LABEL =
  'Number not on WhatsApp or user blocked the business'

/** Strip everything except digits so +9198... and 9198... always match. */
export function normalizePhoneDigits(phone?: string | null): string {
  return (phone ?? '').replace(/\D/g, '')
}

/**
 * True when a WhatsApp delivery error indicates the recipient cannot be reached
 * on WhatsApp (Meta #131026 "Message undeliverable" or Gupshup 1002 "not on WhatsApp").
 */
export function isWhatsAppUndeliverableError(errorDetail?: string | null): boolean {
  if (!errorDetail) return false
  const text = String(errorDetail)
  return (
    /\b131026\b/.test(text) ||
    /message\s+undeliverable/i.test(text) ||
    /not on whatsapp/i.test(text)
  )
}

/**
 * Inspects recent WhatsApp delivery logs (newest-first, lightweight projection) and returns
 * the set of normalized phone digits whose *latest* delivery outcome is a #131026 / undeliverable
 * failure. If a newer message to that phone was delivered or read, the phone is not flagged.
 */
export async function getUndeliverableWhatsAppPhones(db: TenantDb): Promise<Set<string>> {
  const undeliverable = new Set<string>()
  const resolved = new Set<string>()

  try {
    const snap = await db
      .col('whatsapp_logs')
      .select('to', 'status', 'deliveryStatus', 'errorDetail', 'sentAt')
      .orderBy('sentAt', 'desc')
      .limit(500)
      .get()

    for (const doc of snap.docs) {
      const data = doc.data() as any
      const digits = normalizePhoneDigits(data.to)
      if (!digits || resolved.has(digits)) continue

      const status = String(data.status ?? '')
      const deliveryStatus = String(data.deliveryStatus ?? '')

      if (deliveryStatus === 'delivered' || deliveryStatus === 'read') {
        // A newer message succeeded — clear any older failure for this number
        resolved.add(digits)
        continue
      }

      if (
        (status === 'failed' || deliveryStatus === 'failed') &&
        isWhatsAppUndeliverableError(data.errorDetail)
      ) {
        undeliverable.add(digits)
        resolved.add(digits)
      }
    }
  } catch (err) {
    console.error('[whatsapp-status-lookup]', err)
  }

  return undeliverable
}

/**
 * Returns true if the patient is flagged as WhatsApp-undeliverable, either via
 * persisted patient field or via recent WhatsApp delivery logs.
 */
export function isPatientWhatsAppUndeliverable(
  patient: { phone?: string | null; whatsappUndeliverable?: boolean | null },
  undeliverablePhones: Set<string>
): boolean {
  const digits = normalizePhoneDigits(patient.phone)
  if (!digits) return false
  return patient.whatsappUndeliverable === true || undeliverablePhones.has(digits)
}

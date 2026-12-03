import { timingSafeEqual } from 'node:crypto'
import { adminDb } from '@/lib/firebase/server'
import { tenantDb } from '@/lib/db/tenant'
import { gupshupErrorMessage } from '@/lib/whatsappTemplates'
import { handleInboundMessage } from '@/lib/whatsappInbox'
import { isWhatsAppUndeliverableError, normalizePhoneDigits } from '@/lib/whatsappStatus'

// Gupshup delivery updates (message-event). Gupshup does not sign these, so the URL itself carries a
// secret (GUPSHUP_WEBHOOK_SECRET). It must answer 2xx within 10 seconds, so unknown events are simply accepted.

const RANK: Record<string, number> = { sent: 1, delivered: 2, read: 3 }

const same = (a: string, b: string) => {
  const x = Buffer.from(a), y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

export async function POST(request: Request, { params }: { params: Promise<{ secret: string }> }) {
  const expected = process.env.GUPSHUP_WEBHOOK_SECRET
  const { secret } = await params
  if (!expected || !same(secret, expected)) return new Response('Not found', { status: 404 })

  try {
    const body = await request.json().catch(() => null)
    if (body?.type === 'message') {
      // A patient wrote to the shared number: answer once with the clinic's contact numbers.
      const from = body.payload?.source ?? body.payload?.sender?.phone
      if (typeof from === 'string') await handleInboundMessage(from)
      return new Response('ok')
    }
    if (body?.type !== 'message-event') return new Response('ok')
    const event = body.payload ?? {}
    const type = String(event.type ?? '')
    if (type !== 'sent' && type !== 'delivered' && type !== 'read' && type !== 'failed') return new Response('ok')

    // The id we stored is the one Gupshup returned when sending (gsId); fall back to the WhatsApp id.
    let index: FirebaseFirestore.DocumentSnapshot | null = null
    for (const id of [event.gsId, event.id]) {
      if (typeof id !== 'string' || !id) continue
      const snap = await adminDb.collection('whatsapp_message_index').doc(id).get()
      if (snap.exists) { index = snap; break }
    }
    if (!index) return new Response('ok')
    const { clinicId, storage, logId } = index.data() as { clinicId: string; storage: 'legacy' | 'scoped'; logId: string }

    const db = tenantDb({ clinicId, storage } as any)
    const ref = db.col('whatsapp_logs').doc(logId)
    const log = await ref.get()
    if (!log.exists) return new Response('ok')

    // When the event happened: Gupshup's own time (seconds) if given, else the webhook's, else now.
    const rawTs = Number(event.payload?.ts ?? 0) * 1000 || Number(body.timestamp ?? 0) || Date.now()
    const at = new Date(rawTs)
    const times = { ...((log.data()?.deliveryTimes as Record<string, Date> | undefined) ?? {}) }
    if (!times[type]) times[type] = at

    const recipientDigits = normalizePhoneDigits(log.data()?.to)
    const syncPatientFlag = async (flag: boolean, reason?: string) => {
      if (!recipientDigits) return
      try {
        const variants = Array.from(new Set([`+${recipientDigits}`, recipientDigits]))
        const snaps = await Promise.all(
          variants.map((v) => db.col('patients').where('phone', '==', v).get())
        )
        const seen = new Set<string>()
        for (const s of snaps) {
          for (const pDoc of s.docs) {
            if (seen.has(pDoc.id)) continue
            seen.add(pDoc.id)
            if (flag) {
              await pDoc.ref.update({
                whatsappUndeliverable: true,
                whatsappUndeliverableReason: reason ?? null,
                whatsappUndeliverableAt: at,
              })
            } else if (pDoc.data()?.whatsappUndeliverable) {
              await pDoc.ref.update({
                whatsappUndeliverable: false,
                whatsappUndeliverableReason: null,
              })
            }
          }
        }
      } catch (err) {
        console.error('[gupshup-webhook-patient-flag]', err)
      }
    }

    if (type === 'failed') {
      const inner = event.payload ?? {}
      const errorDetail = gupshupErrorMessage(
        inner.code,
        String(inner.reason ?? 'WhatsApp could not deliver the message')
      )
      await ref.update({
        status: 'failed',
        deliveryStatus: 'failed',
        deliveryTimes: times,
        errorDetail,
      })
      if (isWhatsAppUndeliverableError(errorDetail) || isWhatsAppUndeliverableError(String(inner.reason ?? ''))) {
        await syncPatientFlag(true, errorDetail)
      }
    } else {
      const current = String(log.data()?.deliveryStatus ?? '')
      // Updates can arrive out of order; never step backwards (read -> delivered).
      await ref.update((RANK[type] ?? 0) > (RANK[current] ?? 0) ? { deliveryStatus: type, deliveryTimes: times } : { deliveryTimes: times })
      if (type === 'delivered' || type === 'read') {
        await syncPatientFlag(false)
      }
    }
  } catch (err) {
    console.error('[gupshup-webhook]', err)
  }
  return new Response('ok')
}

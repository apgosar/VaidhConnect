import { getTenant } from '@/lib/tenant/resolve'
import { tenantDb } from '@/lib/db/tenant'
import { getSession } from '@/lib/auth/session'
import { forbid } from '@/lib/auth/access'
import { constructMessageBody } from '@/lib/whatsapp'
import { dayBoundsInTz } from '@/lib/time'
import { type NextRequest } from 'next/server'
import { apiError } from '@/lib/errors'

type RangeKey = 'all' | 'today' | 'yesterday' | '7d'
type StatusKey = 'all' | 'sent' | 'failed'

// GET /api/doctor/whatsapp-logs?limit=50&before=<ISO>&range=all|today|yesterday|7d&status=all|sent|failed
export async function GET(request: NextRequest) {
  try {
    const tenant = await getTenant()
    if (!tenant) return apiError('CLINIC_NOT_FOUND')
    const db = tenantDb(tenant)
    const session = await getSession()
    if (!session?.uid) {
      return apiError('UNAUTHORIZED')
    }
    const denied = forbid(session, 'logs:view')
    if (denied) return denied

    const params = request.nextUrl.searchParams
    const limit = Math.min(Math.max(1, parseInt(params.get('limit') ?? '50') || 50), 100)
    const before = params.get('before')
    const range = (params.get('range') ?? 'all') as RangeKey
    const statusFilter = (params.get('status') ?? 'all') as StatusKey

    const now = new Date()
    const tz = tenant.timezone
    const todayBounds = dayBoundsInTz(now, tz)
    const yesterdayBounds = dayBoundsInTz(new Date(now.getTime() - 86_400_000), tz)
    const sevenDaysStart = dayBoundsInTz(new Date(now.getTime() - 6 * 86_400_000), tz).start

    // Single-field query on `sentAt` avoids needing composite Firestore indexes.
    let query: any = db.col('whatsapp_logs')

    if (range === 'today') {
      query = query
        .where('sentAt', '>=', todayBounds.start)
        .where('sentAt', '<=', todayBounds.end)
    } else if (range === 'yesterday') {
      query = query
        .where('sentAt', '>=', yesterdayBounds.start)
        .where('sentAt', '<=', yesterdayBounds.end)
    } else if (range === '7d') {
      query = query.where('sentAt', '>=', sevenDaysStart)
    }

    query = query.orderBy('sentAt', 'desc')

    if (before) {
      query = query.startAfter(new Date(before))
    }

    // For bounded date ranges or status filters, fetch a larger slice so counts & filtered results are accurate.
    const fetchLimit = range !== 'all' ? 500 : statusFilter !== 'all' ? 200 : limit
    query = query.limit(fetchLimit)

    const snap = await query.get()

    const allLogs = snap.docs.map((doc: any) => {
      const data = doc.data()
      const msgParams = data.params ?? []
      const messageBody = data.messageBody || constructMessageBody(data.templateName, msgParams)
      const sentAtDate: Date | null = data.sentAt?.toDate?.() ?? null

      return {
        id: doc.id,
        to: data.to,
        templateName: data.templateName,
        messageType: data.messageType ?? data.templateName,
        recipientName: data.recipientName ?? '',
        params: msgParams,
        messageBody,
        status: data.status as 'sent' | 'failed',
        deliveryStatus: data.deliveryStatus ?? null,
        deliveryTimes: Object.fromEntries(
          Object.entries((data.deliveryTimes ?? {}) as Record<string, any>).map(([k, v]) => [
            k,
            v?.toDate?.()?.toISOString() ?? null,
          ])
        ),
        errorDetail: data.errorDetail ?? null,
        sentAt: sentAtDate?.toISOString() ?? null,
        _sentAtMs: sentAtDate?.getTime() ?? 0,
      }
    })

    const todayStartMs = todayBounds.start.getTime()
    const todayEndMs = todayBounds.end.getTime()

    const counts = {
      total: allLogs.length,
      sent: allLogs.filter((l: any) => l.status === 'sent').length,
      failed: allLogs.filter((l: any) => l.status === 'failed').length,
      today: allLogs.filter((l: any) => l._sentAtMs >= todayStartMs && l._sentAtMs <= todayEndMs).length,
    }

    const filtered =
      statusFilter === 'all'
        ? allLogs
        : allLogs.filter((l: any) => l.status === statusFilter)

    const logs = filtered.map(({ _sentAtMs: _, ...rest }: any) => rest)
    const hasMore = range === 'all' && snap.docs.length === fetchLimit
    const nextCursor = snap.docs.length > 0 ? allLogs[allLogs.length - 1]?.sentAt ?? null : null

    return Response.json({ logs, counts, hasMore, nextCursor })
  } catch (error) {
    console.error('[whatsapp-logs-get]', error)
    return apiError('SERVER_ERROR')
  }
}

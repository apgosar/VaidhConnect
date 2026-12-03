'use client'

import { useState, useEffect, useCallback } from 'react'
import { format, parseISO } from 'date-fns'
import { MessageSquare, CheckCircle2, XCircle, RefreshCw, ChevronDown, Phone, Info, Copy, Check, X } from 'lucide-react'
import { Alert } from '@/components/ui/Alert'
import { isWhatsAppUndeliverableError } from '@/lib/whatsappStatus'
import { WhatsAppWarningBadge } from '@/components/doctor/WhatsAppWarningBadge'

interface WhatsAppLog {
  id: string
  to: string
  templateName: string
  messageType: string
  recipientName: string
  params: string[]
  messageBody?: string
  status: 'sent' | 'failed'
  deliveryStatus?: 'sent' | 'delivered' | 'read' | 'failed' | null
  deliveryTimes?: Partial<Record<'sent' | 'delivered' | 'read' | 'failed', string | null>>
  errorDetail: string | null
  sentAt: string | null
}

type RangeKey = 'all' | 'today' | 'yesterday' | '7d'
type StatusKey = 'all' | 'sent' | 'failed'

const RANGE_OPTIONS: { value: RangeKey; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'today', label: 'Today' },
  { value: 'yesterday', label: 'Yesterday' },
  { value: '7d', label: 'Last 7 days' },
]

const MESSAGE_TYPE_COLORS: Record<string, { bg: string; text: string; border: string }> = {
  'Booking Confirmation': { bg: 'rgba(28,92,70,0.08)', text: 'var(--color-pine)', border: 'rgba(28,92,70,0.20)' },
  'Cancellation':         { bg: 'rgba(181,74,60,0.07)', text: '#B54A3C', border: 'rgba(181,74,60,0.18)' },
  'Appointment Reminder': { bg: 'rgba(201,161,93,0.10)', text: 'var(--color-gold-dark)', border: 'rgba(201,161,93,0.25)' },
  'Daily Summary (Morning)': { bg: 'rgba(15,61,46,0.07)', text: 'var(--color-forest)', border: 'rgba(15,61,46,0.18)' },
  'Daily Summary (Update)':  { bg: 'rgba(15,61,46,0.07)', text: 'var(--color-forest)', border: 'rgba(15,61,46,0.18)' },
}

function getTypeStyle(messageType: string) {
  return MESSAGE_TYPE_COLORS[messageType] ?? {
    bg: 'rgba(122,139,127,0.10)',
    text: 'var(--color-sage)',
    border: 'rgba(122,139,127,0.22)',
  }
}

function LogCard({ log }: { log: WhatsAppLog }) {
  const [expanded, setExpanded] = useState(false)
  const [copied, setCopied] = useState(false)
  const typeStyle = getTypeStyle(log.messageType)
  const isSent = log.status === 'sent'
  const isUndeliverable = !isSent && isWhatsAppUndeliverableError(log.errorDetail)

  const handleCopyBody = () => {
    if (!log.messageBody) return
    navigator.clipboard.writeText(log.messageBody)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <div
      className="card-data overflow-hidden transition-shadow hover:shadow-md"
      style={{ borderLeft: `3px solid ${isSent ? 'var(--color-pine)' : '#B54A3C'}` }}
    >
      {/* Header row */}
      <div className="flex flex-wrap items-start gap-x-3 gap-y-2 p-4">
        {/* Status icon */}
        <div
          className="w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0 mt-0.5"
          style={{ background: isSent ? 'rgba(28,92,70,0.10)' : 'rgba(181,74,60,0.09)' }}
        >
          {isSent
            ? <CheckCircle2 size={18} style={{ color: 'var(--color-pine)' }} />
            : <XCircle size={18} style={{ color: '#B54A3C' }} />
          }
        </div>

        {/* Main info */}
        <div className="flex-1 min-w-0 basis-40">
          <div className="flex flex-wrap items-center gap-2 mb-1">
            {/* Message type pill */}
            <span
              className="text-xs font-bold px-2.5 py-0.5 rounded-full"
              style={{ background: typeStyle.bg, color: typeStyle.text, border: `1px solid ${typeStyle.border}` }}
            >
              {log.messageType}
            </span>
            {/* Status badge */}
            <span
              className="text-xs font-bold uppercase tracking-wide px-2 py-0.5 rounded-full"
              style={{
                background: isSent ? 'rgba(28,92,70,0.08)' : 'rgba(181,74,60,0.08)',
                color: isSent ? 'var(--color-pine)' : '#B54A3C',
              }}
            >
              {log.status === 'sent' && log.deliveryStatus && log.deliveryStatus !== 'sent' ? log.deliveryStatus : log.status}
            </span>
            {isUndeliverable && <WhatsAppWarningBadge variant="inline" />}
          </div>

          {/* Recipient row */}
          <div className="flex flex-wrap items-center gap-3 text-sm">
            {log.recipientName && (
              <span className="font-semibold" style={{ color: 'var(--color-charcoal)' }}>
                {log.recipientName}
              </span>
            )}
            <span className="flex items-center gap-1 font-tabular" style={{ color: 'var(--color-sage)' }}>
              <Phone size={11} />
              {log.to}
            </span>
          </div>

          {/* When each delivery step happened */}
          {log.deliveryTimes && (['sent', 'delivered', 'read', 'failed'] as const).some(k => log.deliveryTimes?.[k]) && (
            <p className="text-xs mt-1.5 font-tabular" style={{ color: 'var(--color-sage)' }}>
              {(['sent', 'delivered', 'read', 'failed'] as const)
                .filter(k => log.deliveryTimes?.[k])
                .map(k => `${k[0].toUpperCase()}${k.slice(1)} ${format(parseISO(log.deliveryTimes![k]!), 'dd MMM, hh:mm:ss a')}`)
                .join('  ·  ')}
            </p>
          )}

          {/* Error detail */}
          {!isSent && log.errorDetail && (
            <p className="text-xs mt-1.5 rounded px-2 py-1" style={{ color: '#B54A3C', background: 'rgba(181,74,60,0.06)' }}>
              {log.errorDetail}
            </p>
          )}
        </div>

        {/* Timestamp + expand */}
        <div className="flex flex-col items-end gap-1.5 flex-shrink-0 ml-auto">
          {log.sentAt && (
            <p className="text-xs font-tabular" style={{ color: 'var(--color-sage)' }}>
              {format(parseISO(log.sentAt), 'dd MMM, hh:mm a')}
            </p>
          )}
          {log.params.length > 0 && (
            <button
              onClick={() => setExpanded(v => !v)}
              className="flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded transition-colors"
              style={{ color: 'var(--color-sage)', background: expanded ? 'var(--color-linen-dark)' : 'transparent' }}
            >
              <Info size={12} />
              {expanded ? 'Hide' : 'Raw Params'}
              <ChevronDown size={11} style={{ transform: expanded ? 'rotate(180deg)' : 'none', transition: 'transform 0.18s' }} />
            </button>
          )}
        </div>
      </div>

      <div className="px-4 pb-4">
        {/* Message body: full width of the card */}
        {log.messageBody && (
          <div
            className="p-3 rounded-lg text-sm whitespace-pre-wrap relative group"
            style={{
              background: 'rgba(255, 255, 255, 0.75)',
              border: '1px solid var(--color-sage-border)',
              color: 'var(--color-charcoal)',
            }}
          >
            <div className="flex items-center justify-between gap-2 mb-1.5 pb-1 border-b border-black/5 text-xs font-semibold uppercase tracking-wider text-[var(--color-sage)]">
              <span className="flex items-center gap-1">
                <MessageSquare size={11} />
                Message Body
              </span>
              <button
                type="button"
                onClick={handleCopyBody}
                className="flex items-center gap-1 text-xs font-normal hover:text-[var(--color-forest)] transition-colors px-1.5 py-0.5 rounded hover:bg-black/5"
                title="Copy message text"
              >
                {copied ? (
                  <>
                    <Check size={11} className="text-green-600" />
                    <span className="text-green-600">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy size={11} />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>
            <p className="leading-relaxed text-[13px]">{log.messageBody}</p>
          </div>
        )}
      </div>

      {/* Expanded params */}
      {expanded && log.params.length > 0 && (
        <div
          className="px-4 pb-4"
          style={{ borderTop: '1px solid var(--color-sage-border)', paddingTop: '12px' }}
        >
          <p className="text-xs font-bold uppercase tracking-wider mb-2" style={{ color: 'var(--color-sage)' }}>
            Raw Template Parameters
          </p>
          <div className="space-y-1">
            {log.params.map((p, i) => (
              <div key={i} className="flex gap-2 text-xs">
                <span
                  className="w-5 h-5 rounded flex items-center justify-center font-bold flex-shrink-0"
                  style={{ background: 'var(--color-primary-bg)', color: 'var(--color-forest)' }}
                >
                  {i + 1}
                </span>
                <span style={{ color: 'var(--color-charcoal-mid)' }}>{p}</span>
              </div>
            ))}
          </div>
          <p className="text-xs mt-2 font-tabular" style={{ color: 'var(--color-sage-light)' }}>
            Template: <code style={{ fontFamily: 'monospace' }}>{log.templateName}</code>
          </p>
        </div>
      )}
    </div>
  )
}

export default function WhatsAppLogsPage() {
  const [logs, setLogs] = useState<WhatsAppLog[]>([])
  const [counts, setCounts] = useState({ total: 0, sent: 0, failed: 0, today: 0 })
  const [dateRange, setDateRange] = useState<RangeKey>('all')
  const [statusFilter, setStatusFilter] = useState<StatusKey>('all')
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [hasMore, setHasMore] = useState(false)
  const [nextCursor, setNextCursor] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const fetchLogs = useCallback(async (opts?: { before?: string; range?: RangeKey; status?: StatusKey }) => {
    const activeRange = opts?.range ?? dateRange
    const activeStatus = opts?.status ?? statusFilter
    const before = opts?.before
    const isFetchingMore = !!before

    if (isFetchingMore) setLoadingMore(true)
    else setLoading(true)
    setError(null)

    try {
      const qs = new URLSearchParams({
        limit: '50',
        range: activeRange,
        status: activeStatus,
      })
      if (before) qs.set('before', before)

      const res = await fetch(`/api/doctor/whatsapp-logs?${qs.toString()}`)
      const data = await res.json()

      if (!res.ok) throw new Error(data.error ?? 'Failed to load logs')

      const newLogs: WhatsAppLog[] = data.logs ?? []
      if (isFetchingMore) {
        setLogs(prev => [...prev, ...newLogs])
        if (data.counts) {
          setCounts(prev => ({
            total: prev.total + data.counts.total,
            sent: prev.sent + data.counts.sent,
            failed: prev.failed + data.counts.failed,
            today: prev.today + data.counts.today,
          }))
        }
      } else {
        setLogs(newLogs)
        if (data.counts) {
          setCounts(data.counts)
        } else {
          setCounts({
            total: newLogs.length,
            sent: newLogs.filter(l => l.status === 'sent').length,
            failed: newLogs.filter(l => l.status === 'failed').length,
            today: newLogs.filter(l => l.sentAt && new Date(l.sentAt).toDateString() === new Date().toDateString()).length,
          })
        }
      }
      setHasMore(Boolean(data.hasMore))
      setNextCursor(data.nextCursor ?? null)
    } catch (err: any) {
      setError(err.message ?? 'Something went wrong')
    } finally {
      setLoading(false)
      setLoadingMore(false)
    }
  }, [dateRange, statusFilter])

  useEffect(() => {
    fetchLogs({ range: dateRange, status: statusFilter })
  }, [dateRange, statusFilter, fetchLogs])

  const handleLoadMore = () => {
    const cursor = nextCursor ?? logs[logs.length - 1]?.sentAt
    if (cursor) fetchLogs({ before: cursor, range: dateRange, status: statusFilter })
  }

  const toggleStatus = (target: 'sent' | 'failed') => {
    setStatusFilter(prev => (prev === target ? 'all' : target))
  }

  const hasActiveFilter = dateRange !== 'all' || statusFilter !== 'all'
  const rangeLabel = RANGE_OPTIONS.find(r => r.value === dateRange)?.label ?? 'All'

  return (
    <div className="space-y-5 animate-fade-in">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1
            className="text-2xl font-bold"
            style={{ fontFamily: 'var(--font-display)', color: 'var(--color-charcoal)' }}
          >
            WhatsApp Logs
          </h1>
          <p className="text-sm mt-0.5" style={{ color: 'var(--color-sage)' }}>
            All WhatsApp messages sent by the system
          </p>
        </div>
        <button
          onClick={() => fetchLogs()}
          disabled={loading}
          className="btn btn-outline btn-sm flex items-center gap-1.5"
        >
          <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
          Refresh
        </button>
      </div>

      {/* Quick Date Filter Chips */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {RANGE_OPTIONS.map(opt => {
            const active = dateRange === opt.value
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => setDateRange(opt.value)}
                className="px-3.5 py-1.5 rounded-full text-xs font-medium transition-all"
                style={{
                  background: active ? 'var(--color-forest)' : 'white',
                  color: active ? 'white' : 'var(--color-charcoal-mid)',
                  border: active ? '1px solid var(--color-forest)' : '1px solid var(--color-sage-border)',
                }}
              >
                {opt.label}
              </button>
            )
          })}
        </div>

        {hasActiveFilter && (
          <button
            type="button"
            onClick={() => {
              setDateRange('all')
              setStatusFilter('all')
            }}
            className="inline-flex items-center gap-1 text-xs font-medium px-2.5 py-1 rounded-full hover:bg-black/5 transition-colors"
            style={{ color: 'var(--color-sage)' }}
          >
            <X size={12} />
            Clear filters
          </button>
        )}
      </div>

      {/* Clickable Stats bar */}
      {!loading && (counts.total > 0 || hasActiveFilter) && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {/* Total */}
          <button
            type="button"
            onClick={() => setStatusFilter('all')}
            aria-pressed={statusFilter === 'all'}
            className="card-data p-4 text-center transition-all hover:shadow-md cursor-pointer"
            style={{
              border: statusFilter === 'all' ? '1.5px solid var(--color-forest)' : '1px solid var(--color-sage-border)',
              background: statusFilter === 'all' ? 'rgba(15,61,46,0.04)' : undefined,
            }}
          >
            <p className="text-2xl font-bold font-tabular" style={{ color: 'var(--color-forest)' }}>
              {counts.total}
            </p>
            <p className="text-xs mt-1 font-medium" style={{ color: 'var(--color-sage)' }}>
              {dateRange === 'all' ? 'Total Shown' : `Total (${rangeLabel})`}
            </p>
          </button>

          {/* Successful */}
          <button
            type="button"
            onClick={() => toggleStatus('sent')}
            aria-pressed={statusFilter === 'sent'}
            className="card-data p-4 text-center transition-all hover:shadow-md cursor-pointer"
            style={{
              border: statusFilter === 'sent' ? '2px solid var(--color-pine)' : '1px solid var(--color-sage-border)',
              background: statusFilter === 'sent' ? 'rgba(28,92,70,0.08)' : undefined,
            }}
          >
            <p className="text-2xl font-bold font-tabular" style={{ color: 'var(--color-pine)' }}>
              {counts.sent}
            </p>
            <p className="text-xs mt-1 font-medium" style={{ color: statusFilter === 'sent' ? 'var(--color-pine)' : 'var(--color-sage)' }}>
              Successful {statusFilter === 'sent' ? '· Filtered' : ''}
            </p>
          </button>

          {/* Failed */}
          <button
            type="button"
            onClick={() => toggleStatus('failed')}
            aria-pressed={statusFilter === 'failed'}
            className="card-data p-4 text-center transition-all hover:shadow-md cursor-pointer"
            style={{
              border: statusFilter === 'failed' ? '2px solid #B54A3C' : '1px solid var(--color-sage-border)',
              background: statusFilter === 'failed' ? 'rgba(181,74,60,0.08)' : undefined,
            }}
          >
            <p className="text-2xl font-bold font-tabular" style={{ color: '#B54A3C' }}>
              {counts.failed}
            </p>
            <p className="text-xs mt-1 font-medium" style={{ color: statusFilter === 'failed' ? '#B54A3C' : 'var(--color-sage)' }}>
              Failed {statusFilter === 'failed' ? '· Filtered' : ''}
            </p>
          </button>

          {/* Today */}
          <button
            type="button"
            onClick={() => setDateRange(prev => (prev === 'today' ? 'all' : 'today'))}
            aria-pressed={dateRange === 'today'}
            className="card-data p-4 text-center transition-all hover:shadow-md cursor-pointer"
            style={{
              border: dateRange === 'today' ? '2px solid var(--color-link)' : '1px solid var(--color-sage-border)',
              background: dateRange === 'today' ? 'rgba(15,61,46,0.05)' : undefined,
            }}
          >
            <p className="text-2xl font-bold font-tabular" style={{ color: 'var(--color-link)' }}>
              {counts.today}
            </p>
            <p className="text-xs mt-1 font-medium" style={{ color: dateRange === 'today' ? 'var(--color-link)' : 'var(--color-sage)' }}>
              Today {dateRange === 'today' ? '· Filtered' : ''}
            </p>
          </button>
        </div>
      )}

      {/* Content */}
      {error && <Alert>{error}</Alert>}

      {loading ? (
        <div className="flex items-center justify-center py-16 gap-2" style={{ color: 'var(--color-sage)' }}>
          <div className="spinner" />
          <span className="text-sm">Loading logs...</span>
        </div>
      ) : logs.length === 0 && !error ? (
        <div className="card p-12 text-center">
          <div
            className="w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4"
            style={{ background: 'var(--color-primary-bg)' }}
          >
            <MessageSquare size={28} style={{ color: 'var(--color-sage)' }} />
          </div>
          <p className="font-semibold" style={{ color: 'var(--color-charcoal)' }}>
            {hasActiveFilter ? 'No messages match this filter' : 'No messages yet'}
          </p>
          <p className="text-sm mt-1" style={{ color: 'var(--color-sage)' }}>
            {hasActiveFilter
              ? 'Try selecting a different date range or status card above.'
              : 'WhatsApp messages will appear here once the system sends them.'}
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {logs.map(log => (
            <LogCard key={log.id} log={log} />
          ))}

          {hasMore && (
            <button
              onClick={handleLoadMore}
              disabled={loadingMore}
              className="btn btn-outline w-full flex items-center justify-center gap-2"
            >
              {loadingMore ? (
                <><div className="spinner w-4 h-4" style={{ borderTopColor: 'var(--color-forest)' }} /><span>Loading...</span></>
              ) : (
                <><ChevronDown size={15} /><span>Load More</span></>
              )}
            </button>
          )}
        </div>
      )}
    </div>
  )
}

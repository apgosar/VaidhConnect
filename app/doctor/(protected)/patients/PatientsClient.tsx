'use client'

import { useState, useEffect, useMemo } from 'react'
import Link from 'next/link'
import { format } from 'date-fns'
import {
  Search, Users, ChevronRight, Calendar, ChevronLeft,
  ArrowUpDown, Download, Clock, FilePlus2, X
} from 'lucide-react'
import { ContactButtons } from '@/components/doctor/ContactButtons'
import { WhatsAppWarningBadge } from '@/components/doctor/WhatsAppWarningBadge'
import { PlanBadge } from '@/components/doctor/PlanBadge'
import { usePatientPlans } from '@/components/doctor/usePatientPlans'
import { PLAN_COLORS, type PatientPlan } from '@/lib/patientPlans'
import { computeAge, formatDateOnly } from '@/lib/slots'
import { ageSex } from '@/lib/gender'
import { LangText } from '@/components/ui/LangText'

interface Patient {
  id: string
  name: string
  phone: string
  dob?: string | null
  gender?: string | null
  medicalHistory?: string | null
  email?: string | null
  lastVisit?: string | null
  nextVisit?: string | null
  whatsappUndeliverable?: boolean
  plan?: PatientPlan | null
  _count: { appointments: number }
}

type SortKey = 'newest' | 'recent_visit' | 'most_visits' | 'name_asc' | 'name_desc'
type FilterKey = 'all' | 'recent_30d' | 'upcoming' | 'inactive_90d' | 'never_visited'

const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: 'newest', label: 'Newest registered' },
  { value: 'recent_visit', label: 'Most recent visit' },
  { value: 'most_visits', label: 'Most appointments' },
  { value: 'name_asc', label: 'Name (A → Z)' },
  { value: 'name_desc', label: 'Name (Z → A)' },
]

const FILTER_CHIPS: { value: FilterKey; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'recent_30d', label: 'Visited (30d)' },
  { value: 'upcoming', label: 'Upcoming' },
  { value: 'inactive_90d', label: 'Due follow-up (3m+)' },
  { value: 'never_visited', label: 'Never visited' },
]

export default function PatientsClient({ canPrescribe }: { canPrescribe: boolean }) {
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<SortKey>('newest')
  const [filter, setFilter] = useState<FilterKey>('all')
  // Id of the plan to show, or empty for everyone. Works together with the search, the sorting and the other chips.
  const [plan, setPlan] = useState('')
  const plans = usePatientPlans()
  const [patients, setPatients] = useState<Patient[]>([])
  const [loading, setLoading] = useState(true)
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(10)
  const [total, setTotal] = useState(0)
  const [totalAll, setTotalAll] = useState(0)

  const todayYmd = useMemo(() => format(new Date(), 'yyyy-MM-dd'), [])

  useEffect(() => {
    const timer = setTimeout(() => {
      searchPatients(query, sort, filter, plan, page, limit)
    }, 250)
    return () => clearTimeout(timer)
  }, [query, sort, filter, plan, page, limit])

  const searchPatients = async (
    q: string,
    s: SortKey,
    f: FilterKey,
    planId: string,
    p: number,
    l: number
  ) => {
    setLoading(true)
    try {
      const qs = new URLSearchParams({
        q,
        sort: s,
        filter: f,
        page: String(p),
        limit: String(l),
        ...(planId ? { plan: planId } : {}),
      })
      const res = await fetch(`/api/patients/search?${qs.toString()}`)
      const data = await res.json()
      setPatients(data.patients ?? [])
      setTotal(data.total ?? 0)
      setTotalAll(data.totalAll ?? data.total ?? 0)
    } finally {
      setLoading(false)
    }
  }

  const formatPatientId = (id: string) => `PAT-${id.slice(-6).toUpperCase()}`
  const totalPages = Math.ceil(total / limit) || 1
  const isFiltered = query.trim().length > 0 || filter !== 'all' || plan !== ''

  const exportUrl = useMemo(() => {
    const qs = new URLSearchParams({
      q: query,
      sort,
      filter,
      export: 'csv',
      ...(plan ? { plan } : {}),
    })
    return `/api/patients/search?${qs.toString()}`
  }, [query, sort, filter, plan])

  return (
    <div className="space-y-4 animate-fade-in max-w-4xl">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <h1
            className="text-2xl font-bold"
            style={{ fontFamily: 'var(--font-display)', color: 'var(--color-charcoal)' }}
          >
            Patients
          </h1>
          {!loading && (
            <span
              className="text-xs font-semibold px-2.5 py-0.5 rounded-full font-tabular"
              style={{ background: 'var(--color-primary-bg)', color: 'var(--color-forest)' }}
            >
              {isFiltered ? `${total} of ${totalAll}` : totalAll}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <a
            href={exportUrl}
            download
            className={`btn btn-outline btn-sm text-xs flex items-center gap-1.5 ${total === 0 ? 'opacity-50 pointer-events-none' : ''}`}
            title="Export current patient list to CSV"
          >
            <Download size={14} aria-hidden="true" />
            <span>Export CSV</span>
          </a>
          <div className="flex items-center gap-1.5">
            <label htmlFor="show" className="text-xs font-medium" style={{ color: 'var(--color-sage)' }}>Show:</label>
            <select
              id="show"
              value={limit}
              onChange={e => {
                setLimit(Number(e.target.value))
                setPage(1)
              }}
              className="form-input py-1.5 px-2.5 text-sm cursor-pointer"
              style={{ width: 'auto' }}
            >
              <option value={10}>10</option>
              <option value={20}>20</option>
              <option value={30}>30</option>
            </select>
          </div>
        </div>
      </div>

      {/* Search + Sort Bar */}
      <div className="flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1">
          <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--color-sage)' }} />
          <input
            aria-label="Search patients by name, phone number, or patient ID"
            type="text"
            className="form-input pl-10 pr-9 py-2.5 text-sm sm:text-base"
            placeholder="Search by name, phone, or PAT ID..."
            value={query}
            onChange={e => {
              setQuery(e.target.value)
              setPage(1)
            }}
            autoComplete="off"
          />
          {loading ? (
            <div className="spinner absolute right-3 top-1/2 -translate-y-1/2" />
          ) : query ? (
            <button
              type="button"
              onClick={() => { setQuery(''); setPage(1) }}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded hover:bg-black/5"
              style={{ color: 'var(--color-sage)' }}
              aria-label="Clear search"
            >
              <X size={15} />
            </button>
          ) : null}
        </div>

        <div className="relative flex items-center sm:w-52 shrink-0">
          <ArrowUpDown
            size={15}
            className="absolute left-3 pointer-events-none"
            style={{ color: 'var(--color-sage)' }}
            aria-hidden="true"
          />
          <select
            aria-label="Sort patients"
            value={sort}
            onChange={e => {
              setSort(e.target.value as SortKey)
              setPage(1)
            }}
            className="form-input pl-9 py-2.5 text-sm cursor-pointer w-full"
          >
            {SORT_OPTIONS.map(opt => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Quick Filter Chips */}
      <div className="flex flex-wrap items-center gap-2">
        {FILTER_CHIPS.map(chip => {
          const active = filter === chip.value
          return (
            <button
              key={chip.value}
              type="button"
              onClick={() => {
                setFilter(chip.value)
                setPage(1)
              }}
              className="px-3 py-1.5 rounded-full text-xs font-medium transition-all"
              style={{
                background: active ? 'var(--color-forest)' : 'white',
                color: active ? 'white' : 'var(--color-charcoal-mid)',
                border: active ? '1px solid var(--color-forest)' : '1px solid var(--color-sage-border)',
              }}
            >
              {chip.label}
            </button>
          )
        })}
        {plans.map(p => {
          const active = plan === p.id
          const { solid } = PLAN_COLORS[p.color]
          return (
            <button
              key={p.id}
              type="button"
              aria-pressed={active}
              title={active ? 'Show all patients again' : `Show only ${p.name} patients`}
              onClick={() => {
                setPlan(active ? '' : p.id)
                setPage(1)
              }}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-bold transition-all"
              style={{ background: active ? solid : 'white', color: active ? 'white' : solid, border: `1px solid ${solid}` }}
            >
              {p.code}
              {active && <X size={12} aria-hidden="true" />}
            </button>
          )
        })}
      </div>

      {/* Results */}
      {patients.length === 0 && !loading ? (
        <div className="card p-10 text-center">
          {isFiltered ? (
            <div className="space-y-3">
              <p className="text-sm" style={{ color: 'var(--color-sage)' }}>
                No patients match your current search or filter.
              </p>
              <button
                type="button"
                onClick={() => {
                  setQuery('')
                  setFilter('all')
                  setPlan('')
                  setPage(1)
                }}
                className="btn btn-outline btn-sm"
              >
                Reset filters
              </button>
            </div>
          ) : (
            <>
              <Users size={40} className="mx-auto mb-3" style={{ color: 'var(--color-sage-light)' }} />
              <p style={{ color: 'var(--color-sage)' }}>No patients registered yet.</p>
            </>
          )}
        </div>
      ) : (
        <>
          <div className="space-y-3 lg:space-y-0 lg:grid lg:grid-cols-2 lg:gap-3">
            {patients.map(patient => {
              const tag = ageSex(patient.dob, patient.gender ?? undefined, todayYmd)
              const fallbackAge = !tag && patient.dob ? `${computeAge(patient.dob)} yrs` : ''
              return (
                // The whole card opens the patient (the name link stretches over it); action buttons sit above that link.
                <div
                  key={patient.id}
                  className="card relative p-4 flex items-center justify-between gap-3 hover:shadow-md transition-shadow group"
                >
                  <div className="flex items-start gap-3.5 min-w-0 flex-1">
                    <div
                      className="w-11 h-11 rounded-full flex items-center justify-center text-white font-bold flex-shrink-0 mt-0.5"
                      style={{ background: 'var(--color-forest)' }}
                    >
                      {patient.name.charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <p className="font-semibold truncate" style={{ color: 'var(--color-charcoal)' }}>
                          <Link href={`/doctor/patients/${patient.id}`} className="after:absolute after:inset-0">
                            <LangText>{patient.name}</LangText>
                          </Link>
                          {(tag || fallbackAge) && (
                            <span className="font-normal text-xs ml-1.5" style={{ color: 'var(--color-sage)' }}>
                              {tag || fallbackAge}
                            </span>
                          )}
                        </p>
                        <PlanBadge plan={patient.plan} />
                        {patient.whatsappUndeliverable && <WhatsAppWarningBadge variant="compact" />}
                        <span
                          className="text-xs font-bold px-2 py-0.5 rounded-full font-tabular tracking-wide whitespace-nowrap"
                          style={{ background: 'var(--color-primary-bg)', color: 'var(--color-forest)' }}
                        >
                          {formatPatientId(patient.id)}
                        </span>
                      </div>
                      {patient.whatsappUndeliverable && (
                        <div className="mt-1">
                          <WhatsAppWarningBadge variant="inline" />
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1">
                        <span className="text-xs flex items-center gap-1 whitespace-nowrap" style={{ color: 'var(--color-sage)' }}>
                          <Calendar size={11} aria-hidden="true" />
                          {patient._count.appointments === 0
                            ? 'No visits'
                            : `${patient._count.appointments} visit${patient._count.appointments !== 1 ? 's' : ''}`}
                        </span>
                        {patient.lastVisit && (
                          <span className="text-xs flex items-center gap-1 whitespace-nowrap font-tabular" style={{ color: 'var(--color-sage)' }}>
                            <Clock size={11} aria-hidden="true" />
                            Last: {formatDateOnly(patient.lastVisit)}
                          </span>
                        )}
                        {patient.nextVisit && (
                          <span
                            className="text-xs font-medium px-1.5 py-0.5 rounded font-tabular whitespace-nowrap"
                            style={{ background: 'rgba(15,61,46,0.08)', color: 'var(--color-forest)' }}
                          >
                            Next: {formatDateOnly(patient.nextVisit)}
                          </span>
                        )}
                      </div>

                      <div className="relative z-10 mt-2 flex flex-wrap items-center gap-2">
                        <ContactButtons phone={patient.phone} name={patient.name} />
                        {canPrescribe && patient.phone && (
                          <Link
                            href={`/doctor/quick-prescription?patient=${patient.id}&phone=${encodeURIComponent(patient.phone)}`}
                            className="btn btn-outline btn-sm text-xs py-1 px-2 flex items-center gap-1"
                            title={`Quick prescription for ${patient.name}`}
                          >
                            <FilePlus2 size={13} aria-hidden="true" />
                            <span>Quick Rx</span>
                          </Link>
                        )}
                      </div>
                    </div>
                  </div>
                  <ChevronRight size={16} className="shrink-0" style={{ color: 'var(--color-sage-light)' }} />
                </div>
              )
            })}
          </div>

          {/* Pagination Controls — full width below the 2-column grid */}
          {total > limit && (
            <div
              className="flex flex-wrap items-center justify-between gap-2 pt-4 border-t"
              style={{ borderColor: 'var(--color-sage-border)' }}
            >
              <p className="text-xs" style={{ color: 'var(--color-sage)' }}>
                Showing {(page - 1) * limit + 1} to {Math.min(page * limit, total)} of {total} patients
              </p>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setPage(p => Math.max(1, p - 1))}
                  disabled={page === 1}
                  className="btn btn-outline btn-sm px-2 disabled:opacity-50"
                  aria-label="Previous page"
                >
                  <ChevronLeft size={16} />
                </button>
                <span className="text-sm font-medium font-tabular" style={{ color: 'var(--color-charcoal)' }}>
                  Page {page} of {totalPages}
                </span>
                <button
                  onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                  disabled={page === totalPages}
                  className="btn btn-outline btn-sm px-2 disabled:opacity-50"
                  aria-label="Next page"
                >
                  <ChevronRight size={16} />
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}

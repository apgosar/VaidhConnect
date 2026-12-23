import type { TenantDb } from '../db/tenant'
import { countComplaints, type ComplaintUse } from '../complaints'
import { hasTreatment, type PastRx, type Treatment } from '../pastRx'

/**
 * Every chief complaint saved at the clinic so far, and the treatment prescribed for each, for the prescription
 * form's suggestions. Built from the visits and prescriptions themselves, so it covers all past ones without a
 * migration, and kept in one cached document so opening a prescription does not read them all. Rebuilt daily;
 * each prescription is added, or corrected, as it is saved. No patient details are kept in it.
 */
const MAX_COMPLAINTS = 1000
const MAX_PRESCRIPTIONS = 500
/** A Firestore document holds 1 MB; this leaves plenty for the complaints. */
const MAX_PRESCRIPTION_BYTES = 600_000
const REBUILD_AFTER_MS = 24 * 60 * 60 * 1000

/** One prescription; `id` lets a later edit replace it. */
interface Row extends Treatment { id: string; complaint: string; at: number }
/** The prescriptions are kept as JSON text: they are only ever read whole, and Firestore then does not index their insides. */
interface CacheDoc { builtAtMs: number; items: ComplaintUse[]; prescriptions?: string }

export interface ComplaintCatalog { complaints: ComplaintUse[]; prescriptions: PastRx[] }

const cacheDoc = (db: TenantDb) => db.col('cache').doc('chief_complaints')

function toRow(id: string, complaint: unknown, rx: Record<string, unknown>, at: number): Row | null {
  const text = (v: unknown) => (typeof v === 'string' ? v : '')
  const row: Row = {
    id, complaint: text(complaint).trim(), at,
    diagnosis: text(rx.diagnosis), medicines: Array.isArray(rx.medicines) ? rx.medicines : [],
    investigations: text(rx.investigations), advice: Array.isArray(rx.advice) ? rx.advice : [], adviceOther: text(rx.adviceOther),
  }
  return row.complaint && hasTreatment(row) ? row : null
}

/** Newest first, as many as fit. */
function pack(rows: Row[]): string {
  const parts: string[] = []
  let bytes = 2
  for (const row of [...rows].sort((a, b) => b.at - a.at).slice(0, MAX_PRESCRIPTIONS)) {
    const part = JSON.stringify(row)
    bytes += Buffer.byteLength(part) + 1
    if (bytes > MAX_PRESCRIPTION_BYTES) break
    parts.push(part)
  }
  return `[${parts.join(',')}]`
}

/** The same treatment for the same complaint is offered once, with how often it was used. */
function distinct(rows: Row[]): PastRx[] {
  const seen = new Map<string, PastRx>()
  for (const { at, ...row } of rows) {
    const key = JSON.stringify({ ...row, id: undefined }).toLowerCase()
    const hit = seen.get(key)
    if (hit) hit.uses++
    else seen.set(key, { complaint: row.complaint, diagnosis: row.diagnosis, medicines: row.medicines, investigations: row.investigations, advice: row.advice, adviceOther: row.adviceOther, lastUsedMs: at, uses: 1 }) // rows are newest first
  }
  return [...seen.values()]
}

export async function readComplaintCatalog(db: TenantDb, now = new Date()): Promise<ComplaintCatalog> {
  const cached = (await cacheDoc(db).get()).data() as CacheDoc | undefined
  if (cached?.prescriptions && now.getTime() - cached.builtAtMs < REBUILD_AFTER_MS) {
    return { complaints: cached.items, prescriptions: distinct(JSON.parse(cached.prescriptions)) }
  }

  const [visits, prescriptions] = await Promise.all([
    db.col('appointments').select('chiefComplaint').get(),
    db.col('prescriptions').select('appointmentId', 'diagnosis', 'medicines', 'investigations', 'advice', 'adviceOther', 'updatedAt').get(),
  ])
  const complaintOf = new Map(visits.docs.map(d => [d.id, d.data().chiefComplaint as string | undefined]))
  const items = countComplaints([...complaintOf.values()]).slice(0, MAX_COMPLAINTS)
  const packed = pack(prescriptions.docs.flatMap(d => {
    const rx = d.data()
    return toRow(d.id, complaintOf.get(rx.appointmentId), rx, rx.updatedAt?.toDate?.().getTime() ?? 0) ?? []
  }))
  await cacheDoc(db).set({ builtAtMs: now.getTime(), items, prescriptions: packed })
  return { complaints: items, prescriptions: distinct(JSON.parse(packed)) }
}

/** Makes a prescription just saved available straight away, in place of its earlier version. If two saves race, the daily rebuild picks up the lost one. */
export async function rememberPrescription(db: TenantDb, id: string, complaint: string | null | undefined, rx: Record<string, unknown>, now = new Date()) {
  const cached = (await cacheDoc(db).get()).data() as CacheDoc | undefined
  if (!cached?.prescriptions) return // not built yet; the first request reads everything, this one included
  const known = new Set(cached.items.map(i => i.text.toLowerCase()))
  const fresh = countComplaints([complaint]).filter(c => !known.has(c.text.toLowerCase()))
  const row = toRow(id, complaint, rx, now.getTime())
  const others = (JSON.parse(cached.prescriptions) as Row[]).filter(r => r.id !== id)
  await cacheDoc(db).update({
    items: [...cached.items.slice(0, MAX_COMPLAINTS - fresh.length), ...fresh],
    prescriptions: pack(row ? [row, ...others] : others),
  })
}

import { z } from 'zod'
import { featureGate } from '@/lib/tenant/features'
import { getTenant } from '@/lib/tenant/resolve'
import { tenantDb } from '@/lib/db/tenant'
import { getSession } from '@/lib/auth/session'
import { forbid } from '@/lib/auth/access'
import { parseBody, phoneSchema } from '@/lib/validation'
import { audit } from '@/lib/audit'
import { rateLimit } from '@/lib/ratelimit'
import { apiError } from '@/lib/errors'
import { prescriptionContentShape } from '@/lib/modules/prescriptionSchema'
import { createQuickConsult, QuickConsultError, type QuickConsultInput } from '@/lib/modules/quickConsult'
import { PrescriptionError } from '@/lib/modules/prescriptions'
import { ScanError } from '@/lib/modules/rxScans'
import { MAX_SCANS_PER_VISIT } from '@/lib/constants'
import { GENDERS } from '@/lib/gender'

const text = (max: number) => z.string().trim().max(max)
const bodySchema = z.object({
  patientId: z.string().min(1).max(128).optional(),
  gender: z.enum(GENDERS).optional(),
  patient: z.object({
    name: text(100).min(2, 'Enter the patient\'s full name'),
    phone: phoneSchema,
    gender: z.enum(GENDERS).optional(),
    ageYears: z.number().int().min(0, 'Enter a valid age').max(120, 'Enter a valid age').optional(),
    dob: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Enter a valid date of birth').optional(),
  }).optional(),
  ...prescriptionContentShape,
}).refine(b => !!b.patientId !== !!b.patient, 'Choose an existing patient or enter the new patient\'s details')

const CONSULTS_PER_HOUR = 60

// POST /api/doctor/quick-prescription — a consultation held by phone or video: add the patient if new, record
// the visit and save the prescription. Sending it on WhatsApp is the existing /api/prescriptions/[id]/whatsapp.
// JSON, or multipart when there are photos of a handwritten prescription: the same JSON as `data`, plus `photo` files.
export async function POST(request: Request) {
  try {
    const tenant = await getTenant()
    if (!tenant) return apiError('CLINIC_NOT_FOUND')
    const gated = featureGate(tenant, 'prescriptions')
    if (gated) return gated
    const session = await getSession()
    if (!session?.uid) return apiError('UNAUTHORIZED')
    const denied = forbid(session, 'prescriptions:manage') ?? forbid(session, 'patients:manage')
    if (denied) return denied
    if (!(await rateLimit(tenantDb(tenant), `quick-rx:${session.uid}`, CONSULTS_PER_HOUR, 3600))) return apiError('RATE_LIMITED')

    const form = request.headers.get('content-type')?.startsWith('multipart/form-data') ? await request.formData().catch(() => null) : null
    const files = (form?.getAll('photo') ?? []).filter((f): f is File => typeof f !== 'string')
    if (files.length > MAX_SCANS_PER_VISIT) return Response.json({ error: `A visit can have up to ${MAX_SCANS_PER_VISIT} photos.` }, { status: 400 })
    const parsed = await parseBody(form ? new Request(request.url, { method: 'POST', body: String(form.get('data') ?? '') }) : request, bodySchema)
    if ('error' in parsed) return parsed.error
    const d = parsed.data
    if (d.patient && d.patient.ageYears === undefined && !d.patient.dob) {
      return Response.json({ error: 'Enter the patient\'s age or date of birth' }, { status: 400 })
    }

    let result
    try {
      const photos = await Promise.all(files.map(async f => ({ size: f.size, data: Buffer.from(await f.arrayBuffer()) })))
      result = await createQuickConsult(tenant, session.uid, { ...d, photos } as QuickConsultInput)
    } catch (e) {
      if (e instanceof QuickConsultError || e instanceof PrescriptionError || e instanceof ScanError) return Response.json({ error: e.message }, { status: e.status })
      throw e
    }

    await audit(tenant, session, 'consult.quick', `appointments/${result.appointmentId}`, { patientCreated: result.patientCreated, ...(files.length ? { photos: files.length } : {}) })
    return Response.json(result, { status: 201 })
  } catch (error) {
    console.error('[quick-prescription]', error)
    return apiError('SERVER_ERROR')
  }
}

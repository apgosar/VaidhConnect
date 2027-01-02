'use client'

import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import { Camera, ImagePlus, Trash2 } from 'lucide-react'
import { Alert } from '@/components/ui/Alert'
import { useConfirm } from '@/components/ui/ConfirmDialog'
import { MAX_SCANS_PER_VISIT } from '@/lib/constants'
import { readFailure, networkFailureText } from '@/lib/clientErrors'

interface Scan { id: string; url: string; uploadedAt: string }

const MAX_SIDE = 2200

/** Phone photos are 5-12 MB. Shrinking them first makes the upload quick on a mobile connection; the server does the final pass. */
async function shrink(file: File): Promise<File> {
  try {
    if (!file.type.startsWith('image/')) return file
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale)
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    bitmap.close()
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.82))
    return blob && blob.size < file.size ? new File([blob], 'prescription.jpg', { type: 'image/jpeg' }) : file
  } catch {
    return file // the browser could not read it here; the server will say if it is not a photo
  }
}

/** What the box is for, and the two ways to add a photo: the phone's camera or its photo library. */
function PhotoPicker({ busy, onPick }: { busy: boolean; onPick: (files: File[]) => void }) {
  const camera = useRef<HTMLInputElement>(null)
  const gallery = useRef<HTMLInputElement>(null)
  const pick = (list: FileList | null) => {
    const files = Array.from(list ?? [])
    if (camera.current) camera.current.value = ''
    if (gallery.current) gallery.current.value = ''
    if (files.length > 0) onPick(files)
  }
  return (
    <>
      <div>
        <h4 id="hw-rx-title" className="font-semibold text-slate-800 text-sm">Wrote it on paper?</h4>
        <p className="text-xs text-slate-600">Add a photo of the handwritten prescription. When you tap Save &amp; share, the patient gets it on WhatsApp as a PDF.</p>
      </div>

      {/* capture="environment" opens the rear camera on a phone; on a computer it is an ordinary file picker */}
      <input ref={camera} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1} aria-label="Take a photo of the prescription" onChange={e => pick(e.target.files)} />
      <input ref={gallery} type="file" accept="image/*" multiple className="sr-only" tabIndex={-1} aria-label="Choose prescription photos from the gallery" onChange={e => pick(e.target.files)} />
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className="btn btn-outline" disabled={busy} onClick={() => camera.current?.click()}>
          <Camera size={16} aria-hidden="true" /> Take photo
        </button>
        <button type="button" className="btn btn-outline" disabled={busy} onClick={() => gallery.current?.click()}>
          <ImagePlus size={16} aria-hidden="true" /> From gallery
        </button>
      </div>
    </>
  )
}

function PhotoStrip<P extends { url: string }>({ photos, onRemove }: { photos: P[]; onRemove: (photo: P) => void }) {
  if (photos.length === 0) return null
  return (
    <ul className="flex gap-2 overflow-x-auto pb-1">
      {photos.map((p, i) => (
        <li key={p.url} className="relative w-24 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
          <a href={p.url} target="_blank" rel="noopener" aria-label={`Open handwritten prescription page ${i + 1}`}>
            {/* eslint-disable-next-line @next/next/no-img-element -- a short-lived signed link, or a photo not uploaded yet; next/image would cache and proxy it */}
            <img src={p.url} alt={`Handwritten prescription, page ${i + 1}`} className="aspect-[3/4] w-full object-cover" loading="lazy" />
          </a>
          <button type="button" onClick={() => onRemove(p)} aria-label={`Remove photo ${i + 1}`}
            className="absolute right-1 top-1 flex items-center justify-center rounded-full bg-white/90 text-red-600 shadow" style={{ width: 36, height: 36 }}>
            <Trash2 size={16} aria-hidden="true" />
          </button>
        </li>
      ))}
    </ul>
  )
}

/** A photo chosen before the visit exists. `url` is a local preview; revoke it when the photo is dropped. */
export interface DraftPhoto { url: string; file: File }

/**
 * The same box for Quick prescription, where there is no visit to attach the photos to until it is saved: they
 * stay on this device and go up together with the prescription. Nothing may be saved while `onBusy` says true.
 */
export function HandwrittenRxDraft({ photos, onChange, onBusy }: {
  photos: DraftPhoto[]
  onChange: Dispatch<SetStateAction<DraftPhoto[]>>
  onBusy: (busy: boolean) => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const add = async (files: File[]) => {
    const room = MAX_SCANS_PER_VISIT - photos.length
    setError(files.length > room ? `A visit can have up to ${MAX_SCANS_PER_VISIT} photos. The extra ones were not added.` : '')
    if (room <= 0) return
    setBusy(true); onBusy(true)
    const added = (await Promise.all(files.slice(0, room).map(shrink))).map(file => ({ file, url: URL.createObjectURL(file) }))
    onChange(prev => [...prev, ...added])
    setBusy(false); onBusy(false)
  }
  const remove = (photo: DraftPhoto) => {
    URL.revokeObjectURL(photo.url)
    setError('')
    onChange(prev => prev.filter(p => p !== photo))
  }

  return (
    <section className="rounded-xl border border-dashed border-slate-300 p-3 space-y-2" aria-labelledby="hw-rx-title">
      <PhotoPicker busy={busy} onPick={add} />
      {busy && <p role="status" className="text-sm text-slate-600">Adding the photo...</p>}
      {error && <Alert variant="error">{error}</Alert>}
      <PhotoStrip photos={photos} onRemove={remove} />
    </section>
  )
}

/**
 * Photos of a handwritten prescription, kept with the visit. "Take photo" opens the phone's camera;
 * "Choose from gallery" opens the photo library (several at once). Once the
 * prescription is saved, these photos are what the patient receives, so the page is told how many there are
 * (`onCount`) and when an upload starts, ends or fails: it must not send before the photo is in.
 */
export function HandwrittenRx({ appointmentId, savedAlready = false, onCount, onUpload }: {
  appointmentId: string
  /** The prescription is saved and not being edited: no upload buttons, and nothing at all when there are no photos. */
  savedAlready?: boolean
  onCount?: (count: number) => void
  /** Called even if this box has since left the screen, so the page never loses track of an upload. */
  onUpload?: (event: 'start' | 'done' | 'failed') => void
}) {
  const [scans, setScans] = useState<Scan[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const { confirm, dialog } = useConfirm()

  const show = useCallback((list: Scan[]) => { setScans(list); onCount?.(list.length) }, [onCount])

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/appointments/${appointmentId}/rx-scans`)
      if (res.ok) show((await res.json()).scans ?? [])
    } catch { /* the list is a convenience; adding a photo still works */ }
  }, [appointmentId, show])
  useEffect(() => { load() }, [load])

  const upload = async (files: File[]) => {
    setBusy(true); setError(''); onUpload?.('start')
    let outcome: 'done' | 'failed' = 'failed'
    try {
      const fd = new FormData()
      for (const f of await Promise.all(files.map(shrink))) fd.append('photo', f)
      const res = await fetch(`/api/appointments/${appointmentId}/rx-scans`, { method: 'POST', body: fd })
      if (!res.ok) { setError(await readFailure(res, 'Could not add the photo.')); await load(); return }
      show((await res.json()).scans ?? [])
      outcome = 'done'
    } catch {
      setError(networkFailureText())
    } finally {
      setBusy(false); onUpload?.(outcome)
    }
  }

  const remove = async (scan: Scan) => {
    if (!(await confirm({ title: 'Remove this photo?', message: 'It will be deleted from this visit.', confirmLabel: 'Remove', danger: true }))) return
    setError('')
    try {
      const res = await fetch(`/api/appointments/${appointmentId}/rx-scans/${scan.id}`, { method: 'DELETE' })
      if (!res.ok) { setError(await readFailure(res, 'Could not remove the photo.')); return }
      show(scans.filter(s => s.id !== scan.id))
    } catch {
      setError(networkFailureText())
    }
  }

  // After a prescription is saved there is nothing to add: show the photos already kept, or nothing at all.
  if (savedAlready && scans.length === 0) return null

  return (
    <section className="rounded-xl border border-dashed border-slate-300 p-3 space-y-2" aria-labelledby="hw-rx-title">
      {savedAlready ? (
        <h4 id="hw-rx-title" className="font-semibold text-slate-800 text-sm">Handwritten prescription photos</h4>
      ) : (
        <PhotoPicker busy={busy} onPick={upload} />
      )}

      {busy && <p role="status" className="text-sm text-slate-600">Adding the photo...</p>}
      {error && <Alert variant="error">{error}</Alert>}

      <PhotoStrip photos={scans} onRemove={remove} />
      {dialog}
    </section>
  )
}

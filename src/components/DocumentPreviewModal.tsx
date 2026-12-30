import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { useQuery } from '../db/useQuery'
import {
  deleteDocument,
  getVehicleEvents,
  reassignDocument,
  setDocumentTags,
} from '../db/documents'
import { formatBytes, openableType } from '../domain/documents'
import { CATEGORY_LABELS, type VehicleDocument } from '../types'
import type { DocumentIndexEntry } from '../domain/documents'
import { DocumentIcon } from './icons'
import { RingCheck } from './motion/RingCheck'
import { ConfirmButton, Tooltip, useBackCloses } from './ui'
import { openInApp } from './saveFile'
import { useLeave } from '../motion/leave'
import { createSheetDrag } from '../motion/sheetMotion'

interface Props {
  entry: DocumentIndexEntry
  onClose: () => void
}

// Glovebox target has a fixed value; event targets use the event id.
const GLOVEBOX_VALUE = 'glovebox'

// Full-screen preview + organize sheet for one document. Preview adapts to the
// file type (inline image, in-app PDF iframe, or a metadata card for anything
// else); every type still gets an Open/Download action. Also hosts the tag
// editor, the reassign picker (same-vehicle events + glovebox), and remove.
export function DocumentPreviewModal({ entry, onClose }: Props) {
  const { doc } = entry
  const url = useMemo(() => URL.createObjectURL(doc.blob), [doc.id])
  useEffect(() => () => URL.revokeObjectURL(url), [url])
  // For anything but an <img>: a page of its own must never run a file's code.
  const openUrl = useMemo(() => URL.createObjectURL(doc.blob.slice(0, doc.blob.size, openableType(doc.mimeType))), [doc.id])
  useEffect(() => () => URL.revokeObjectURL(openUrl), [openUrl])

  const events = useQuery(() => getVehicleEvents(entry.vehicleId), [entry.vehicleId])
  const [tagInput, setTagInput] = useState((doc.tags ?? []).join(', '))
  const [savedTags, setSavedTags] = useState(tagInput)
  const [tagSaved, setTagSaved] = useState(false)

  // A modal <dialog>: it covers the page from anywhere, also from inside a
  // folded section on the car page, and gives focus and Escape for free.
  const ref = useRef<HTMLDialogElement>(null)
  useLeave(ref, 'is-leaving')
  useEffect(() => {
    ref.current?.showModal()
    const root = document.documentElement
    root.classList.add('sheet-open')
    return () => root.classList.remove('sheet-open')
  }, [])
  useBackCloses(() => onClose())

  // On a phone the panel is a sheet: it can be pulled down, like the log form.
  // Not with unsaved tags in it, which a pull by accident would lose.
  const panel = useRef<HTMLDivElement>(null)
  const latest = useRef({ onClose, unsaved: false })
  latest.current = { onClose, unsaved: tagInput !== savedTags }
  useEffect(() => {
    const el = panel.current
    if (!el || matchMedia('(min-width: 640px)').matches) return
    const drag = createSheetDrag({
      sheet: () => (latest.current.unsaved ? null : el),
      close: () => latest.current.onClose(),
    })
    return drag.content(el)
  }, [])

  const currentTarget = doc.linkedTo.type === 'event' ? doc.linkedTo.id : GLOVEBOX_VALUE

  async function onReassign(value: string) {
    if (value === currentTarget) return
    const target: VehicleDocument['linkedTo'] =
      value === GLOVEBOX_VALUE
        ? { type: 'vehicle', id: entry.vehicleId }
        : { type: 'event', id: value }
    await reassignDocument(doc.id, target)
    onClose() // entry is now stale; the list re-renders reactively
  }

  async function saveTags() {
    await setDocumentTags(doc.id, tagInput)
    setSavedTags(tagInput)
    setTagSaved(true)
    setTimeout(() => setTagSaved(false), 1500)
  }

  async function remove() {
    await deleteDocument(doc.id)
    onClose()
  }

  return (
    <dialog
      ref={ref}
      class="modal-backdrop"
      aria-labelledby="doc-modal-title"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose()
      }}
    >
      <div class="modal-panel" ref={panel}>
        <span class="sheet-grab" aria-hidden="true" />
        <div class="modal-head">
          <h3 id="doc-modal-title" class="modal-title" title={doc.filename}>
            {doc.filename}
          </h3>
          <Tooltip label="Close">
            <button type="button" class="modal-close" aria-label="Close" onClick={onClose}>
              ✕
            </button>
          </Tooltip>
        </div>

        <div class="modal-preview">
          {entry.fileType === 'image' ? (
            <img class="preview-media" src={url} alt={doc.filename} />
          ) : entry.fileType === 'pdf' ? (
            <iframe class="preview-media" src={openUrl} title={doc.filename} />
          ) : (
            <div class="preview-fallback">
              <span class="preview-fallback-icon" aria-hidden="true">
                <DocumentIcon />
              </span>
              <p class="muted small">No inline preview for this file type.</p>
            </div>
          )}
        </div>

        <dl class="doc-meta">
          <div>
            <dt>Vehicle</dt>
            <dd>{entry.vehicleName}</dd>
          </div>
          <div>
            <dt>Attached to</dt>
            <dd>{entry.context}</dd>
          </div>
          <div>
            <dt>Type</dt>
            <dd>{doc.mimeType || 'unknown'}</dd>
          </div>
          <div>
            <dt>Size</dt>
            <dd>
              {formatBytes(doc.sizeBytes)}
              {doc.optimized && doc.originalSizeBytes
                ? ` (from ${formatBytes(doc.originalSizeBytes)})`
                : ''}
            </dd>
          </div>
        </dl>

        <a
          class="btn full"
          href={openUrl}
          target="_blank"
          rel="noreferrer"
          download={doc.filename}
          onClick={openInApp(doc.blob, doc.filename)}
        >
          Open / download
        </a>

        <label class="admin-field">
          <span class="muted small">Tags (comma-separated)</span>
          <div class="tag-edit-row">
            <input
              type="text"
              placeholder="e.g. warranty, receipt"
              value={tagInput}
              onInput={(e) => setTagInput((e.target as HTMLInputElement).value)}
            />
            <button type="button" class="btn" onClick={saveTags}>
              <span key={String(tagSaved)} class="swap-text">{tagSaved ? 'Saved' : 'Save'}</span>
              {tagSaved && <RingCheck on arriving />}
            </button>
          </div>
        </label>

        <label class="admin-field">
          <span class="muted small">Reassign to</span>
          <select
            value={currentTarget}
            onChange={(e) => onReassign((e.target as HTMLSelectElement).value)}
          >
            <option value={GLOVEBOX_VALUE}>Glovebox (not an event)</option>
            {(events ?? []).map((ev) => (
              <option key={ev.id} value={ev.id}>
                {ev.kind === 'repair' ? 'Repair' : 'Service'} · {ev.title || CATEGORY_LABELS[ev.category]} · {ev.date}
              </option>
            ))}
          </select>
        </label>

        <ConfirmButton
          class="btn-link danger"
          label="Remove document"
          confirmLabel="Yes, remove this document"
          busyLabel="Removing…"
          onConfirm={remove}
        />
        <p class="muted small">Removing deletes the file only. The service/repair entry stays.</p>
      </div>
    </dialog>
  )
}

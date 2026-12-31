import { useEffect, useMemo, useState } from 'preact/hooks'
import { useQuery } from '../db/useQuery'
import { db } from '../db/db'
import { attachVehicleDocument, buildDocumentIndex } from '../db/documents'
import {
  filterDocuments,
  formatBytes,
  sortDocumentsByDateDesc,
  type DocFileType,
  type DocSource,
  type DocumentIndexEntry,
} from '../domain/documents'
import { DocumentPreviewModal } from '../components/DocumentPreviewModal'
import { EmptyState, Loading, PageHeader } from '../components/ui'
import { DocumentIcon } from '../components/icons'
import { Reflow } from '../components/motion/Reflow'
import { Reveal } from '../components/motion/Reveal'
import { vehicleLabel } from '../domain/vehicle'
import type { Vehicle } from '../types'

interface Props {
  /** Optional deep-link filter (e.g. from a vehicle page). */
  initialVehicleId?: string
}

const SOURCE_LABELS: Record<DocSource, string> = {
  maintenance: 'Service',
  repair: 'Repair',
  glovebox: 'Glovebox',
}
const FILE_TYPE_LABELS: Record<DocFileType, string> = {
  image: 'Images',
  pdf: 'PDFs',
  other: 'Other files',
}

// Cross-vehicle document browser: filter by vehicle / attachment source / file
// type, free-text search, and open any document in the preview sheet. The whole
// index is rebuilt reactively (liveQuery), and filtering/sorting is pure.
export function Documents({ initialVehicleId }: Props) {
  const entries = useQuery(buildDocumentIndex)
  const vehicles = useQuery(() => db.vehicles.orderBy('name').toArray())

  const [vehicleId, setVehicleId] = useState<string>(initialVehicleId ?? '')
  const [source, setSource] = useState<'' | DocSource>('')
  const [fileType, setFileType] = useState<'' | DocFileType>('')
  const [query, setQuery] = useState('')
  const [openId, setOpenId] = useState<string | null>(null)
  // Held here, not in AddFirstFile: that goes away once the first file is in,
  // and a later file in the same batch can still fail.
  const [uploadError, setUploadError] = useState('')

  useEffect(() => {
    if (initialVehicleId) setVehicleId(initialVehicleId)
  }, [initialVehicleId])

  const results = useMemo(() => {
    if (!entries) return []
    return sortDocumentsByDateDesc(
      filterDocuments(entries, {
        vehicleId: vehicleId || null,
        source: source || null,
        fileType: fileType || null,
        query,
      }),
    )
  }, [entries, vehicleId, source, fileType, query])

  // Keep the open modal's entry in sync with the reactive index (e.g. after a
  // tag edit) and drop it if the document was removed/reassigned away.
  const openEntry = openId ? (entries ?? []).find((e) => e.doc.id === openId) ?? null : null
  useEffect(() => {
    if (openId && entries && !entries.some((e) => e.doc.id === openId)) setOpenId(null)
  }, [openId, entries])

  const total = entries?.length ?? 0

  return (
    <section class="page">
      <PageHeader
        title="Documents"
        meta={total > 0 ? `${results.length} of ${total} shown` : undefined}
      />

      {uploadError && <p class="notice notice-error" role="alert">{uploadError}</p>}

      {total > 0 && (
        <div class="doc-filters card">
          <input
            class="doc-search"
            type="search"
            placeholder="Search filename, tag, or context…"
            aria-label="Search documents"
            value={query}
            onInput={(e) => setQuery((e.target as HTMLInputElement).value)}
          />
          <div class="doc-filter-row">
            <select
              aria-label="Filter by vehicle"
              value={vehicleId}
              onChange={(e) => setVehicleId((e.target as HTMLSelectElement).value)}
            >
              <option value="">All vehicles</option>
              {(vehicles ?? []).map((v) => (
                <option key={v.id} value={v.id}>
                  {vehicleLabel(v)}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter by source"
              value={source}
              onChange={(e) => setSource((e.target as HTMLSelectElement).value as DocSource | '')}
            >
              <option value="">All sources</option>
              {(Object.keys(SOURCE_LABELS) as DocSource[]).map((s) => (
                <option key={s} value={s}>
                  {SOURCE_LABELS[s]}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter by file type"
              value={fileType}
              onChange={(e) => setFileType((e.target as HTMLSelectElement).value as DocFileType | '')}
            >
              <option value="">All file types</option>
              {(Object.keys(FILE_TYPE_LABELS) as DocFileType[]).map((t) => (
                <option key={t} value={t}>
                  {FILE_TYPE_LABELS[t]}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {!entries ? (
        <Loading />
      ) : (
        <Reflow of={results}>
          {results.length === 0 ? (
            <EmptyState
              icon={<DocumentIcon type="pdf" />}
              title={total === 0 ? 'No documents yet' : 'No documents match these filters'}
              hint={
                total === 0
                  ? 'Receipts and photos you attach show up here. Insurance and registration fit here too.'
                  : 'Try clearing the search or a filter above.'
              }
              action={total === 0 && vehicles ? <AddFirstFile vehicles={vehicles} onError={setUploadError} /> : undefined}
            />
          ) : (
            <Reveal>
              <ul class="doc-result-list">
                {results.map((e) => (
                  <DocumentResultRow key={e.doc.id} entry={e} onOpen={() => setOpenId(e.doc.id)} />
                ))}
              </ul>
            </Reveal>
          )}
        </Reflow>
      )}

      {openEntry && <DocumentPreviewModal entry={openEntry} onClose={() => setOpenId(null)} />}
    </section>
  )
}

/** The empty page's way in: a file straight into a car's glovebox. */
function AddFirstFile({ vehicles, onError }: { vehicles: Vehicle[]; onError: (message: string) => void }) {
  const [vehicleId, setVehicleId] = useState(vehicles[0]?.id ?? '')
  const [busy, setBusy] = useState(false)
  if (vehicles.length === 0) return <a class="btn" href="#/add-vehicle">Add a car first</a>

  async function onFiles(e: Event) {
    const input = e.target as HTMLInputElement
    const files = Array.from(input.files ?? [])
    input.value = ''
    if (!files.length) return
    setBusy(true)
    onError('')
    const failed: string[] = []
    for (const file of files) {
      try {
        await attachVehicleDocument(vehicleId, file)
      } catch (err) {
        console.error('[Documents]', err)
        failed.push(file.name)
      }
    }
    setBusy(false)
    if (failed.length) onError(`Couldn't save: ${failed.join(', ')}. Please try again.`)
  }

  return (
    <div class="doc-first">
      {vehicles.length > 1 && (
        <select aria-label="Which car is it for?" value={vehicleId} onChange={(e) => setVehicleId((e.target as HTMLSelectElement).value)}>
          {vehicles.map((v) => <option key={v.id} value={v.id}>For {vehicleLabel(v)}</option>)}
        </select>
      )}
      <label class="file-picker">
        <input class="sr-only" type="file" aria-label="Add a file" multiple accept="image/*,application/pdf" disabled={busy} onChange={onFiles} />
        <span class="btn file-picker-button">{busy ? 'Saving…' : 'Add a file'}</span>
      </label>
    </div>
  )
}

function DocumentResultRow({
  entry,
  onOpen,
}: {
  entry: DocumentIndexEntry
  onOpen: () => void
}) {
  const { doc } = entry
  return (
    <li data-reflow={doc.id}>
      <button type="button" class="doc-result" onClick={onOpen}>
        <span class="doc-result-icon" aria-hidden="true">
          <DocumentIcon type={entry.fileType} />
        </span>
        <span class="doc-result-main">
          <span class="doc-result-name">{doc.filename}</span>
          <span class="muted small">
            {entry.vehicleName} · {entry.context}
          </span>
          {doc.tags && doc.tags.length > 0 && (
            <span class="doc-tag-row">
              {doc.tags.map((t) => (
                <span key={t} class="doc-tag">
                  {t}
                </span>
              ))}
            </span>
          )}
        </span>
        <span class="doc-result-size muted small">{formatBytes(doc.sizeBytes)}</span>
      </button>
    </li>
  )
}

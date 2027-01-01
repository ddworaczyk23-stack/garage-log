import { useId, useState } from 'preact/hooks'
import { ConfirmButton } from './ui'
import { useMileageQuestion } from './mileageQuestion'
import { db } from '../db/db'
import { useQuery } from '../db/useQuery'
import { recordCompletedEvent, updateEvent, type RuleOverrideInput } from '../db/events'
import { formatMoney, localDateISO, parseNumberInput } from '../domain/format'
import { costLooksOff } from '../domain/cost'
import { parseQuickEntry } from '../domain/quickEntry'
import { notOnSchedule, SERVICE_GROUPS } from '../domain/serviceGroups'
import { DocumentIcon } from './icons'
import { Collapsible } from './motion/Collapsible'
import {
  CATEGORY_LABELS,
  OVERRIDE_LABELS,
  PERFORMED_BY_LABELS,
  type MaintenanceCategory,
  type MaintenanceEvent,
  type OverrideKind,
  type PerformedBy,
} from '../types'

const OVERRIDE_KINDS = Object.keys(OVERRIDE_LABELS) as OverrideKind[]
const PERFORMED_BY_KINDS = Object.keys(PERFORMED_BY_LABELS) as PerformedBy[]

interface Props {
  vehicleId: string
  kind: 'maintenance' | 'repair'
  /** Present when editing; omitted when adding. */
  existing?: MaintenanceEvent
  /** Pre-selects the category when adding (e.g. "Log" from a schedule row). */
  initialCategory?: MaintenanceCategory
  /** Pre-ticks "Also done" when adding ("Log as one visit"); ignored when editing. */
  initialAdditionalCategories?: MaintenanceCategory[]
  /** Prefills odometer with the vehicle's current mileage estimate on a fresh add. */
  defaultOdometer?: number
  /** Prefills the date on a fresh add (e.g. a checkup's done date); defaults to
   *  today. '' leaves it blank: a past service must not be saved as today's. */
  defaultDate?: string
  /** Prefills the label on a fresh add (e.g. a checkup item with no schedule category). */
  defaultTitle?: string
  existingDocs?: { id: string; filename: string }[]
  onDone: (result: EventFormSaveResult) => void
  onCancel: () => void
  /** When editing: adds Delete at the end of the form. */
  onDelete?: () => Promise<void>
}

export interface EventFormSaveResult {
  kind: 'maintenance' | 'repair'
  category: MaintenanceCategory
  odometerMiles: number
  editing: boolean
}

const todayISO = () => localDateISO(new Date())

// One form, two modes (maintenance/repair) via `kind`, and two flows (add/edit)
// via `existing`. Kept as a single component since the persistence path,
// attachment handling, and layout are identical — only the field subset and
// the submit label change.
export function EventForm({
  vehicleId,
  kind,
  existing,
  initialCategory,
  initialAdditionalCategories,
  defaultOdometer,
  defaultDate,
  defaultTitle,
  existingDocs = [],
  onDone,
  onCancel,
  onDelete,
}: Props) {
  const [date, setDate] = useState(existing?.date ?? defaultDate ?? todayISO())
  const [odometerMiles, setOdometerMiles] = useState(
    existing?.odometerMiles?.toString() ?? (defaultOdometer != null ? String(defaultOdometer) : ''),
  )
  const quickId = useId()
  const [quickEntryText, setQuickEntryText] = useState('')
  const [quickEntryHint, setQuickEntryHint] = useState('')
  const [category, setCategory] = useState<MaintenanceCategory>(
    existing?.category ?? initialCategory ?? (kind === 'maintenance' ? 'oil-change' : 'other'),
  )
  // "Also performed": extra categories this one visit covered (multi-point
  // inspection, battery check, fluid top-off…).
  const [additionalCategories, setAdditionalCategories] = useState<MaintenanceCategory[]>(
    existing?.additionalCategories ?? initialAdditionalCategories ?? [],
  )
  const [title, setTitle] = useState(existing?.title ?? defaultTitle ?? '')
  const [cost, setCost] = useState(existing?.cost?.toString() ?? '')
  const [vendor, setVendor] = useState(existing?.vendor ?? '')
  const [notes, setNotes] = useState(existing?.notes ?? '')

  // Maintenance-only fields.
  const [servicePerformed, setServicePerformed] = useState(existing?.servicePerformed ?? '')
  const [parts, setParts] = useState(existing?.parts ?? '')
  const [fluids, setFluids] = useState(existing?.fluids ?? '')
  const [performedBy, setPerformedBy] = useState<PerformedBy | ''>(existing?.performedBy ?? '')

  // Repair-only fields.
  const [symptom, setSymptom] = useState(existing?.symptom ?? '')
  const [diagnosis, setDiagnosis] = useState(existing?.diagnosis ?? '')
  const [fix, setFix] = useState(existing?.fix ?? '')
  const [labor, setLabor] = useState(existing?.labor ?? '')

  // Maintenance-only: optional rule override (the "next due" fold).
  const [overrideKind, setOverrideKind] = useState<OverrideKind | ''>('')
  const [overrideNote, setOverrideNote] = useState('')
  const [customMiles, setCustomMiles] = useState('')
  const [customMonths, setCustomMonths] = useState('')

  // A routine oil change needs only the fields on top. Everything optional is in
  // three named folds below them. A fold that already holds something when the
  // form opens starts open, so nothing saved is out of sight.
  const startsWithAlso = additionalCategories.some((c) => c !== category)
  const startsWithDetails =
    !!existing &&
    [
      notes,
      parts,
      fluids,
      performedBy,
      servicePerformed,
      diagnosis,
      fix,
      labor,
      // A name of its own, not the one Coast fills in.
      title === (kind === 'maintenance' ? CATEGORY_LABELS[category] : symptom || 'Repair') ? '' : title,
    ].some(Boolean)
  const [showAllServices, setShowAllServices] = useState(false)
  const rules = useQuery(() => db.reminderRules.where('vehicleId').equals(vehicleId).toArray(), [vehicleId])

  const [newFiles, setNewFiles] = useState<File[]>([])
  const [removedDocIds, setRemovedDocIds] = useState<string[]>([])
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const mileage = useMileageQuestion(vehicleId, existing && { id: existing.id, date: existing.date, miles: existing.odometerMiles })
  const mileageAsked = mileage.pending(date, parseNumberInput(odometerMiles))

  const remainingDocs = existingDocs.filter((d) => !removedDocIds.includes(d.id))
  const priorCosts = useQuery(
    () =>
      db.events
        .where('vehicleId')
        .equals(vehicleId)
        .toArray()
        .then((events) =>
          events
            .filter((event) => event.id !== existing?.id && event.category === category && event.cost > 0)
            .map((event) => event.cost),
        ),
    [vehicleId, category, existing?.id],
  )
  const parsedCost = parseNumberInput(cost)
  const costLooksUnusual = parsedCost != null && costLooksOff(parsedCost, priorCosts ?? [])
  const highestPriorCost = priorCosts?.length ? Math.max(...priorCosts) : null

  function handleQuickFill() {
    if (!quickEntryText.trim()) return
    const result = parseQuickEntry(quickEntryText)
    if (result.category) {
      setCategory(result.category)
      setAdditionalCategories(result.additionalCategories)
    }
    if (result.cost != null && !cost.trim()) {
      setCost(String(result.cost))
    }
    if (result.vendor && !vendor.trim()) setVendor(result.vendor)
    if (!title.trim() && quickEntryText.trim()) setTitle(quickEntryText.trim())
    setQuickEntryHint(result.hadMatch ? '' : 'Couldn’t detect a category. Pick one below.')
  }

  async function submit(e: Event) {
    e.preventDefault()
    if (saving) return
    if (!date) {
      setError(kind === 'maintenance' ? 'Enter the date it was done. A rough date is fine.' : 'Enter the date of this repair.')
      return
    }
    const parsedOdometerMiles = parseNumberInput(odometerMiles)
    if (parsedOdometerMiles == null || parsedOdometerMiles < 0) {
      setError('Enter the odometer reading (miles) for this entry.')
      return
    }
    if (customMiles.trim() && parseNumberInput(customMiles) == null) {
      setError('The miles until it’s due again must be a number.')
      return
    }
    if (customMonths.trim() && parseNumberInput(customMonths) == null) {
      setError('The months until it’s due again must be a number.')
      return
    }
    setError('')
    setSaving(true)
    if (await mileage.ask(date, parsedOdometerMiles).catch(() => false)) {
      setSaving(false)
      return
    }

    const base = {
      vehicleId,
      kind,
      date,
      odometerMiles: parsedOdometerMiles,
      category,
      additionalCategories: additionalCategories.filter((c) => c !== category),
      title: title.trim() || (kind === 'maintenance' ? CATEGORY_LABELS[category] : symptom || 'Repair'),
      cost: cost.trim() ? (parseNumberInput(cost) ?? 0) : 0,
      vendor: vendor.trim() || undefined,
      notes: notes.trim() || undefined,
      servicePerformed: kind === 'maintenance' ? servicePerformed.trim() || undefined : undefined,
      parts: parts.trim() || undefined,
      fluids: kind === 'maintenance' ? fluids.trim() || undefined : undefined,
      performedBy: kind === 'maintenance' && performedBy ? performedBy : undefined,
      symptom: kind === 'repair' ? symptom.trim() || undefined : undefined,
      diagnosis: kind === 'repair' ? diagnosis.trim() || undefined : undefined,
      fix: kind === 'repair' ? fix.trim() || undefined : undefined,
      labor: kind === 'repair' ? labor.trim() || undefined : undefined,
    }

    const ruleOverride: RuleOverrideInput | undefined =
      kind === 'maintenance' && (overrideKind || customMiles || customMonths)
        ? {
            overrideKind: overrideKind || null,
            overrideNote: overrideNote.trim() || null,
            customIntervalMiles: parseNumberInput(customMiles),
            customIntervalMonths: parseNumberInput(customMonths),
          }
        : undefined

    try {
      if (existing) {
        await updateEvent(existing.id, base, newFiles, removedDocIds, ruleOverride)
      } else {
        await recordCompletedEvent(base, newFiles, ruleOverride)
      }
      onDone({ kind, category, odometerMiles: parsedOdometerMiles, editing: !!existing })
    } catch (err) {
      console.error('[EventForm]', err)
      setError('Something went wrong saving this entry. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  const also = additionalCategories.filter((c) => c !== category)
  const setAside = notOnSchedule(rules ?? [])
  // Ticked ones always show, or a tick could not be taken back.
  const isShown = (c: MaintenanceCategory) => showAllServices || !setAside.has(c) || also.includes(c)
  const hiddenCount = SERVICE_GROUPS.flatMap((g) => g.categories).filter((c) => c !== category && !isShown(c)).length
  const nextDueChanged = !!(overrideKind || customMiles || customMonths || overrideNote)

  return (
    <form class="card event-form" onSubmit={submit}>
      <h3 class="card-title">
        {existing ? 'Edit' : 'Log'} {kind === 'maintenance' ? 'service' : 'repair'}
      </h3>

      {!existing && (
        <div class="admin-field quick-entry">
          <label class="muted small" for={quickId}>Quick fill (optional)</label>
          <div class="quick-entry-row">
            <input
              id={quickId}
              type="text"
              enterkeyhint="go"
              placeholder="Oil change at Jiffy Lube, $45.99"
              value={quickEntryText}
              onInput={(e) => setQuickEntryText((e.target as HTMLInputElement).value)}
              onKeyDown={(e) => {
                // Enter fills in the fields. It must not save the form.
                if (e.key !== 'Enter' || e.isComposing) return
                e.preventDefault()
                handleQuickFill()
              }}
            />
            <button type="button" class="btn-link" onClick={handleQuickFill}>
              Fill in ↓
            </button>
          </div>
          {quickEntryHint && <p class="muted small quick-entry-hint" role="status">{quickEntryHint}</p>}
        </div>
      )}

      <label class="admin-field">
        <span class="muted small">{kind === 'maintenance' ? 'What was done' : 'Category'}</span>
        <select
          value={category}
          onChange={(e) => setCategory((e.target as HTMLSelectElement).value as MaintenanceCategory)}
        >
          {SERVICE_GROUPS.map((g) => (
            <optgroup key={g.title} label={g.title}>
              {g.categories.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_LABELS[c]}
                </option>
              ))}
            </optgroup>
          ))}
          <option value="other">{CATEGORY_LABELS.other}</option>
        </select>
      </label>

      <div class="admin-when">
        <label class="admin-field">
          <span class="muted small">Date</span>
          <input type="date" value={date} onInput={(e) => setDate((e.target as HTMLInputElement).value)} />
        </label>
        <label class="admin-field">
          <span class="muted small">Odometer (mi)</span>
          <input
            type="number"
            inputMode="numeric"
            value={odometerMiles}
            onInput={(e) => setOdometerMiles((e.target as HTMLInputElement).value)}
          />
        </label>
      </div>

      {kind === 'repair' && (
        <label class="admin-field">
          <span class="muted small">Symptom</span>
          <input
            type="text"
            value={symptom}
            onInput={(e) => setSymptom((e.target as HTMLInputElement).value)}
          />
        </label>
      )}

      <div class="admin-when">
        <label class="admin-field">
          <span class="muted small">Cost ($)</span>
          <input
            type="number"
            inputMode="decimal"
            step="0.01"
            min="0"
            value={cost}
            aria-describedby={costLooksUnusual ? 'cost-sanity-note' : undefined}
            onInput={(e) => setCost((e.target as HTMLInputElement).value)}
          />
        </label>
        <label class="admin-field">
          <span class="muted small">Shop</span>
          <input type="text" value={vendor} onInput={(e) => setVendor((e.target as HTMLInputElement).value)} />
        </label>
      </div>
      {costLooksUnusual && highestPriorCost != null && (
        <span id="cost-sanity-note" class="cost-sanity-note">
          That’s much higher than you’ve paid before for this ({formatMoney(highestPriorCost)}).
          Double-check the amount.
        </span>
      )}

      <div class="admin-field">
        <span class="muted small">Receipt or photo (optional)</span>
        <label class="file-picker">
          <input
            class="sr-only"
            type="file"
            multiple
            accept="image/*,application/pdf"
            onChange={(e) => {
              const input = e.target as HTMLInputElement
              const picked = Array.from(input.files ?? [])
              input.value = '' // so the same file can be picked again
              // Add to what is there: a phone's camera gives one photo at a time.
              setNewFiles((files) => [...files, ...picked])
            }}
          />
          <span class="btn btn-secondary file-picker-button">Add file</span>
          <span class="file-picker-summary">
            {newFiles.length === 0
              ? 'No files selected'
              : `${newFiles.length} ${newFiles.length === 1 ? 'file' : 'files'} selected`}
          </span>
        </label>
      </div>
      {newFiles.length > 0 && (
        <ul class="doc-remove-list">
          {newFiles.map((file, i) => (
            <li key={i}>
              <span class="muted small file-name"><DocumentIcon class="clip-icon" /> {file.name}</span>
              <button
                type="button"
                class="btn-link"
                aria-label={`Remove ${file.name}`}
                onClick={() => setNewFiles((files) => files.filter((f) => f !== file))}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      {remainingDocs.length > 0 && (
        <ul class="doc-remove-list">
          {remainingDocs.map((d) => (
            <li key={d.id}>
              <span class="muted small file-name"><DocumentIcon class="clip-icon" /> {d.filename}</span>
              <button
                type="button"
                class="btn-link"
                data-edits
                onClick={() => setRemovedDocIds((ids) => [...ids, d.id])}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}

      <div class="event-folds">
        <Collapsible
          title="Also done in this visit"
          count={also.length === 1 ? CATEGORY_LABELS[also[0]] : also.length ? `${also.length} added` : undefined}
          defaultOpen={startsWithAlso}
        >
          <div class="also-groups">
            <p class="muted small">Each one updates its own reminder too.</p>
            {SERVICE_GROUPS.map((g) => {
              const shown = g.categories.filter((c) => c !== category && isShown(c))
              if (!shown.length) return null
              return (
                <div key={g.title} role="group" aria-label={g.title}>
                  <span class="also-group-title">{g.title}</span>
                  <div class="also-chips">
                    {shown.map((c) => {
                      const on = additionalCategories.includes(c)
                      return (
                        <button
                          key={c}
                          type="button"
                          class={`also-chip${on ? ' is-on' : ''}`}
                          aria-pressed={on}
                          data-edits
                          onClick={() =>
                            setAdditionalCategories((prev) =>
                              prev.includes(c) ? prev.filter((x) => x !== c) : [...prev, c],
                            )
                          }
                        >
                          {CATEGORY_LABELS[c]}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )
            })}
            {hiddenCount > 0 && (
              <button type="button" class="btn-link also-more" onClick={() => setShowAllServices(true)}>
                Show {hiddenCount} not on this car’s schedule
              </button>
            )}
          </div>
        </Collapsible>

        <Collapsible title="Notes and details" defaultOpen={startsWithDetails}>
          <div class="fold-fields">
            <label class="admin-field">
              <span class="muted small">Notes</span>
              <input type="text" value={notes} onInput={(e) => setNotes((e.target as HTMLInputElement).value)} />
            </label>
            {kind === 'maintenance' ? (
              <>
                <div class="admin-when">
                  <label class="admin-field">
                    <span class="muted small">Parts</span>
                    <input type="text" value={parts} onInput={(e) => setParts((e.target as HTMLInputElement).value)} />
                  </label>
                  <label class="admin-field">
                    <span class="muted small">Fluids</span>
                    <input type="text" value={fluids} onInput={(e) => setFluids((e.target as HTMLInputElement).value)} />
                  </label>
                </div>
              <label class="admin-field">
                <span class="muted small">Who did it</span>
                <select
                  value={performedBy}
                  onChange={(e) => setPerformedBy((e.target as HTMLSelectElement).value as PerformedBy)}
                >
                  <option value="">Not set</option>
                  {PERFORMED_BY_KINDS.map((k) => (
                    <option key={k} value={k}>
                      {PERFORMED_BY_LABELS[k]}
                    </option>
                  ))}
                </select>
              </label>
                {/* Coast no longer asks for this: it says the same as the name below.
                    Entries that have it keep it. */}
                {existing?.servicePerformed && (
                  <label class="admin-field">
                    <span class="muted small">Service performed</span>
                    <input type="text" value={servicePerformed} onInput={(e) => setServicePerformed((e.target as HTMLInputElement).value)} />
                  </label>
                )}
              </>
            ) : (
              <>
                <label class="admin-field">
                  <span class="muted small">Diagnosis</span>
                  <input type="text" value={diagnosis} onInput={(e) => setDiagnosis((e.target as HTMLInputElement).value)} />
                </label>
                <label class="admin-field">
                  <span class="muted small">Fix</span>
                  <input type="text" value={fix} onInput={(e) => setFix((e.target as HTMLInputElement).value)} />
                </label>
                <div class="admin-when">
                  <label class="admin-field">
                    <span class="muted small">Parts</span>
                    <input type="text" value={parts} onInput={(e) => setParts((e.target as HTMLInputElement).value)} />
                  </label>
                  <label class="admin-field">
                    <span class="muted small">Labor</span>
                    <input type="text" value={labor} onInput={(e) => setLabor((e.target as HTMLInputElement).value)} />
                  </label>
                </div>
              </>
            )}
            <label class="admin-field">
              <span class="muted small">Name in your history</span>
              <input type="text" placeholder={kind === 'maintenance' ? CATEGORY_LABELS[category] : symptom || 'Repair'} value={title} onInput={(e) => setTitle((e.target as HTMLInputElement).value)} />
            </label>
          </div>
        </Collapsible>

        {kind === 'maintenance' && (
          <Collapsible title="Change when it’s next due" count={nextDueChanged ? 'Changed' : undefined}>
            <div class="fold-fields">
              <div class="admin-when">
                <label class="admin-field">
                  <span class="muted small">Every (mi)</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    value={customMiles}
                    onInput={(e) => setCustomMiles((e.target as HTMLInputElement).value)}
                  />
                </label>
                <label class="admin-field">
                  <span class="muted small">Every (months)</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    value={customMonths}
                    onInput={(e) => setCustomMonths((e.target as HTMLInputElement).value)}
                  />
                </label>
              </div>
              <label class="admin-field">
                <span class="muted small">Status for this vehicle</span>
                <select
                  value={overrideKind}
                  onChange={(e) => setOverrideKind((e.target as HTMLSelectElement).value as OverrideKind | '')}
                >
                  <option value="">No change</option>
                  {OVERRIDE_KINDS.map((k) => (
                    <option key={k} value={k}>
                      {OVERRIDE_LABELS[k]}
                    </option>
                  ))}
                </select>
              </label>
              <label class="admin-field">
                <span class="muted small">Note about this</span>
                <input type="text" value={overrideNote} onInput={(e) => setOverrideNote((e.target as HTMLInputElement).value)} />
              </label>
            </div>
          </Collapsible>
        )}
      </div>

      {error && <p class="notice notice-error" role="alert">{error}</p>}
      {mileageAsked && <p class="notice notice-warning" role="alert">{mileage.text}</p>}
      {onDelete && (
        <div class="form-delete">
          <ConfirmButton class="btn btn-wide btn-delete" label={kind === 'repair' ? 'Delete this repair' : 'Delete this service'} confirmLabel="Yes, delete it" onConfirm={onDelete} />
        </div>
      )}
      <div class="form-actions">
        <button class="btn" type="submit" disabled={saving}>
          {saving ? 'Saving…' : mileageAsked ? 'Yes, save it' : existing
              ? 'Save changes'
              : kind === 'repair'
                ? 'Log repair'
                : category === 'other'
                  ? 'Log service'
                  : `Log ${CATEGORY_LABELS[category].toLowerCase()}`}
        </button>
        <button class="btn-link" type="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  )
}

export async function loadEventDocs(event: MaintenanceEvent) {
  if (!event.documentIds.length) return []
  const docs = await db.documents.bulkGet(event.documentIds)
  return docs.filter((d): d is NonNullable<typeof d> => !!d).map((d) => ({ id: d.id, filename: d.filename }))
}

import { useState } from 'preact/hooks'
import { db } from '../db/db'
import { useQuery } from '../db/useQuery'
import { importServiceRecords, type ImportableRecord } from '../db/importHistory'
import {
  baselineCategories,
  isAlreadyLogged,
  isImportable,
  looksLikeCarfaxDashboard,
  parseHistoryText,
  type ParsedServiceRow,
} from '../domain/importHistory'
import { formatMiles, formatShortDate, localDateISO, parseNumberInput } from '../domain/format'
import { vehicleLabel } from '../domain/vehicle'
import { PageHeader, SkeletonPage } from '../components/ui'
import { Reveal } from '../components/motion/Reveal'
import { Collapsible } from '../components/motion/Collapsible'
import {
  CATEGORY_LABELS,
  MAINTENANCE_CATEGORIES,
  type MaintenanceCategory,
} from '../types'

interface Props {
  vehicleId: string
}

interface ReviewRow extends ParsedServiceRow {
  /** The user's own tick, or null while Coast decides. */
  included: boolean | null
  editing: boolean
}

// Import past service history (route #/import/<vehicleId>). Paste text (e.g. a
// Carfax Car Care service history), auto-map each line to a maintenance
// category, review/adjust in a table, then create the events — which establish
// the reminder baselines through the normal logging path. Nothing is written
// until "Import" is pressed.
export function ImportHistory({ vehicleId }: Props) {
  const vehicle = useQuery(async () => (await db.vehicles.get(vehicleId)) ?? null, [vehicleId])
  const logged = useQuery(() => db.events.where('vehicleId').equals(vehicleId).toArray(), [vehicleId])
  const [text, setText] = useState('')
  const [rows, setRows] = useState<ReviewRow[] | null>(null)
  const [importing, setImporting] = useState(false)
  const [done, setDone] = useState<{ count: number; rows: number; categories: string[] } | null>(null)

  if (vehicle === undefined) return <SkeletonPage rows={2} />
  if (vehicle === null) {
    return (
      <section class="page">
        <p class="muted">Vehicle not found.</p>
        <a class="btn" href="#/vehicles">
          Back to vehicles
        </a>
      </section>
    )
  }

  function parse() {
    const parsed = parseHistoryText(text).map((r) => ({
      ...r,
      included: null,
      editing: false,
    }))
    setRows(parsed)
    setDone(null)
  }

  function updateRow(i: number, patch: Partial<ReviewRow>) {
    setRows((prev) => prev && prev.map((r, idx) => (idx === i ? { ...r, ...patch } : r)))
  }

  const today = localDateISO(new Date())
  // Worked out on every render, so fixing a date or category updates the row.
  const review = (rows ?? []).map((row) => {
    const future = row.date !== null && row.date > today
    const ready = isImportable(row) && !future
    const repeat = isAlreadyLogged(row, logged ?? [])
    return { row, future, ready, repeat, on: ready && (row.included ?? !repeat) }
  })
  const included = review.filter((r) => r.on).map((r) => r.row)
  const repeats = review.filter((r) => r.repeat).length

  async function runImport() {
    if (!included.length || importing || !logged) return
    setImporting(true)
    const records: ImportableRecord[] = included.map((r) => ({
      date: r.date!,
      miles: r.miles!,
      category: r.category!,
      service: r.service,
    }))
    const count = await importServiceRecords(vehicleId, records)
    setImporting(false)
    setDone({ count, rows: records.length, categories: baselineCategories(included) })
    setRows(null)
    setText('')
  }

  return (
    <section class="page">
      <a class="back-link" href={`#/vehicle/${vehicleId}`}>
        ‹ {vehicleLabel(vehicle)}
      </a>
      <PageHeader title="Import service history" />
      <p class="muted">
        Have your past services on Carfax? Paste them in and each becomes a logged
        service for {vehicleLabel(vehicle)} that sets its maintenance baseline.
      </p>

      {!done && (
        <section class="card">
          <Collapsible title="How to get your history from Carfax">
            <p class="muted small">
              Paste the whole thing. Registration, title, and inspection lines are
              ignored automatically, and you review everything before it's saved.
            </p>

            <h3 class="guide-h">On a computer (easiest)</h3>
            <ol class="guide-steps">
              <li>
                Sign in at <code>carfax.com</code> and open{' '}
                <strong>My Garage → your vehicle → Service History</strong>.
              </li>
              <li>
                Select the whole list. Drag from the first record to the last, or press{' '}
                <strong>Ctrl/⌘ + A</strong>, then copy it (<strong>Ctrl/⌘ + C</strong>).
              </li>
              <li>
                Come back here, paste into the box below, and press <strong>Preview</strong>.
              </li>
            </ol>

            <h3 class="guide-h">On your phone</h3>
            <ol class="guide-steps">
              <li>
                Open the <strong>Carfax Car Care</strong> app (or <code>carfax.com</code> in
                your browser) → your vehicle → <strong>Service History</strong>.
              </li>
              <li>
                Press and hold a record, choose <strong>Select All</strong>, then{' '}
                <strong>Copy</strong>.
              </li>
              <li>
                Open Coast, tap the box below, <strong>Paste</strong>, then{' '}
                <strong>Preview</strong>.
              </li>
            </ol>

            <p class="muted small">
              Fewer taps: import on a computer, then use <strong>Backup → Export</strong>{' '}
              there and <strong>Restore</strong> on your phone to copy everything over.
            </p>
          </Collapsible>
        </section>
      )}

      {done ? (
        <Reveal>
          <section class="card">
            <p class="notice notice-success" role="status">
              Imported {done.count} visit{done.count === 1 ? '' : 's'}
              {done.rows > done.count ? ` from ${done.rows} service records` : ''}.
            </p>
            {done.rows > done.count && (
              <p class="muted small">
                Services done on the same day at the same mileage were combined into a single
                entry tagged with everything performed.
              </p>
            )}
            {done.categories.length > 0 && (
              <p class="muted small">Baselines set for: {done.categories.join(', ')}.</p>
            )}
            <div class="form-actions">
              <a class="btn" href={`#/vehicle/${vehicleId}`}>
                Back to {vehicleLabel(vehicle)}
              </a>
              <button class="btn-link" type="button" onClick={() => setDone(null)}>
                Import more
              </button>
            </div>
          </section>
        </Reveal>
      ) : (
        <>
          <section class="card">
            <label class="admin-field">
              <span class="muted small">
                Paste your copied Carfax service history here, or type one service per line as{' '}
                <code>06/23/2026, 95170, Oil and filter changed</code>. Either works.
              </span>
              <textarea
                class="import-textarea"
                rows={8}
                placeholder={'06/23/2026, 95170, Oil and filter changed\n12/02/2025, 90179, Tires rotated\n06/22/2024, 69284, Cabin air filter replaced'}
                value={text}
                onInput={(e) => setText((e.target as HTMLTextAreaElement).value)}
              />
            </label>
            <button class="btn btn-end" type="button" onClick={parse} disabled={!text.trim()}>
              Preview
            </button>
          </section>

          {rows && (
            <Reveal>
            <section class="card">
              <h3 class="card-title">
                Review ({included.length} of {rows.length} will import)
              </h3>
              {rows.length === 0 ? (
                <p class="muted small">
                  {looksLikeCarfaxDashboard(text)
                    ? 'No past services here. This looks like the Carfax dashboard, which only shows time left. Open Service History in Carfax and copy that instead.'
                    : 'No dated records found. Make sure each service has a date, like 06/23/2026.'}
                </p>
              ) : (
                <>
                  <p class="muted small">
                    Uncheck anything you don't want. Tap a date or mileage to fix it. Rows
                    without a date, mileage, or category can't be imported. Services from the same day and
                    mileage are combined into one entry tagged with everything performed.
                  </p>
                  {repeats > 0 && (
                    <p class="muted small">
                      {repeats === 1 ? '1 service is' : `${repeats} services are`} already in your
                      log for that day, so {repeats === 1 ? "it's" : "they're"} unchecked.
                    </p>
                  )}
                  <ul class="import-list">
                    {review.map(({ row: r, future, ready, repeat, on }, i) => {
                      const facts = [
                        r.date ? formatShortDate(r.date) : 'Add date',
                        r.miles != null ? formatMiles(r.miles) : 'Add mileage',
                      ].join(' · ')
                      return (
                        <li key={i} class={`import-row${ready ? '' : ' is-blocked'}`}>
                          <input
                            type="checkbox"
                            checked={on}
                            disabled={!ready}
                            aria-label={`Include ${r.service}`}
                            onChange={(e) =>
                              updateRow(i, { included: (e.target as HTMLInputElement).checked })
                            }
                          />
                          <div class="import-row-main">
                            <span class="import-row-service">{r.service}</span>
                            {r.editing ? (
                              <div class="import-row-edit">
                                <input
                                  type="date"
                                  max={today}
                                  value={r.date ?? ''}
                                  aria-label={`Date for ${r.service}`}
                                  onChange={(e) =>
                                    updateRow(i, { date: (e.target as HTMLInputElement).value || null })
                                  }
                                />
                                <input
                                  type="number"
                                  inputMode="numeric"
                                  min={0}
                                  placeholder="Mileage"
                                  value={r.miles ?? ''}
                                  aria-label={`Mileage for ${r.service}`}
                                  onInput={(e) => {
                                    const n = parseNumberInput((e.target as HTMLInputElement).value)
                                    updateRow(i, { miles: n !== null && n >= 0 ? Math.round(n) : null })
                                  }}
                                />
                              </div>
                            ) : (
                              <button
                                type="button"
                                class="btn-link import-row-facts"
                                aria-label={`Edit date and mileage for ${r.service}: ${facts}`}
                                onClick={() => updateRow(i, { editing: true })}
                              >
                                {facts}
                              </button>
                            )}
                            {future && <span class="muted small">This date is in the future.</span>}
                            {repeat && <span class="muted small">Already logged</span>}
                          </div>
                          <select
                            class="import-row-cat"
                            value={r.category ?? ''}
                            onChange={(e) => {
                              const v = (e.target as HTMLSelectElement).value
                              updateRow(i, {
                                category: (v || null) as MaintenanceCategory | null,
                                included: v ? true : null,
                              })
                            }}
                          >
                            <option value="">Skip</option>
                            {MAINTENANCE_CATEGORIES.map((c) => (
                              <option key={c} value={c}>
                                {CATEGORY_LABELS[c]}
                              </option>
                            ))}
                          </select>
                        </li>
                      )
                    })}
                  </ul>
                  <button
                    class="btn btn-end"
                    type="button"
                    onClick={runImport}
                    disabled={!included.length || importing || !logged}
                  >
                    {importing
                      ? 'Importing…'
                      : `Import ${included.length} service${included.length === 1 ? '' : 's'}`}
                  </button>
                </>
              )}
            </section>
            </Reveal>
          )}
        </>
      )}
    </section>
  )
}

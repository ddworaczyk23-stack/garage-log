import { useEffect, useRef, useState } from 'preact/hooks'
import { db } from '../db/db'
import { useQuery } from '../db/useQuery'
import { saveCatchUp } from '../db/catchUp'
import { getMileagePoints } from '../db/events'
import { getProjectedMileage } from '../db/summary'
import {
  catchUpQuestions,
  latestServices,
  ROUGH_ANSWERS,
  roughBaseline,
  type FoundService,
  type RoughAnswer,
} from '../domain/catchUp'
import { formatMiles, formatShortDate, localDateISO, parseNumberInput } from '../domain/format'
import { looksLikeCarfaxDashboard, parseHistoryText } from '../domain/importHistory'
import { joinAnd } from '../domain/verdict'
import { mileageClash } from '../domain/mileage'
import { vehicleLabel } from '../domain/vehicle'
import { readScreenshot, ScreenReadError } from '../components/screenReader'
import { PageHeader, SkeletonPage } from '../components/ui'
import { CATEGORY_LABELS, type MaintenanceCategory } from '../types'

type Rough = Partial<Record<MaintenanceCategory, RoughAnswer | 'unsure'>>

/** A service from the screenshot, as it stands after any correction. */
interface Found extends Omit<FoundService, 'date'> {
  date: string | null
  editing: boolean
}

// Shown once, right after a car is added (route #/catch-up/<vehicleId>): one
// tap per question gives the reminders somewhere to start. Everything here is
// optional, and one Carfax screenshot can answer it instead.
export function CatchUp({ vehicleId }: { vehicleId: string }) {
  const car = useQuery(async () => {
    const [vehicle, rules, mileage, points] = await Promise.all([
      db.vehicles.get(vehicleId),
      db.reminderRules.where('vehicleId').equals(vehicleId).toArray(),
      getProjectedMileage(vehicleId),
      getMileagePoints(vehicleId),
    ])
    return { vehicle, questions: catchUpQuestions(rules), mileage, points }
  }, [vehicleId])
  const [rough, setRough] = useState<Rough>({})
  const [found, setFound] = useState<Found[]>([])
  const [shortened, setShortened] = useState<string[]>([])
  const [reading, setReading] = useState(false)
  const [readError, setReadError] = useState('')
  const [saveError, setSaveError] = useState('')
  const [saving, setSaving] = useState(false)
  const here = useRef(true)
  useEffect(() => () => void (here.current = false), [])

  // Takes this page's place in the history, so Back never returns to it.
  const toCar = () => window.location.replace(`#/vehicle/${vehicleId}`)
  // Unknown car, or everything was answered on the schedule step.
  const nothingToAsk = car !== undefined && !saving && (!car.vehicle || !car.questions.length)
  useEffect(() => {
    if (nothingToAsk) toCar()
  }, [nothingToAsk])

  if (!car?.vehicle || !car.questions.length) return <SkeletonPage rows={3} />
  const { vehicle, questions, mileage, points } = car
  const today = localDateISO(new Date())

  const isReady = (f: Found) => f.date !== null && f.date <= today && f.miles !== null
  const ready = found.filter(isReady)
  const roughOnes = questions.flatMap(({ category }) => {
    const answer = rough[category]
    return answer && answer !== 'unsure' && !found.some((f) => f.category === category)
      ? [{ category, answer }]
      : []
  })
  const count = roughOnes.length + ready.length
  const unfinished = ready.length < found.length

  async function onScreenshot(e: Event) {
    const input = e.target as HTMLInputElement
    const file = input.files?.[0]
    input.value = ''
    if (!file) return
    setReadError('')
    setReading(true)
    try {
      const text = await readScreenshot(file)
      if (!here.current) return
      const result = latestServices(parseHistoryText(text), today)
      if (result.found.length) {
        setFound(result.found.map((f) => ({ ...f, editing: f.miles === null })))
        setShortened(result.shortened)
      } else {
        setReadError(
          looksLikeCarfaxDashboard(text)
            ? 'That’s the Carfax dashboard, which only shows time left. Tap History in Carfax and take a screenshot of that.'
            : 'Coast couldn’t find any past services in that picture. Use a screenshot of the History screen in Carfax.',
        )
      }
    } catch (err) {
      if (here.current) {
        setReadError(err instanceof ScreenReadError ? err.message : 'Coast couldn’t read that picture. Please try again.')
      }
    }
    if (here.current) setReading(false)
  }

  function change(category: MaintenanceCategory, patch: Partial<Found>) {
    setFound((list) => list.map((f) => (f.category === category ? { ...f, ...patch } : f)))
  }
  function remove(category: MaintenanceCategory) {
    setFound((list) => list.filter((f) => f.category !== category))
  }

  async function save() {
    if (saving) return
    if (!count) {
      toCar()
      return
    }
    setSaving(true)
    setSaveError('')
    try {
      await saveCatchUp(
        vehicleId,
        roughOnes.map(({ category, answer }) => ({
          category,
          baseline: roughBaseline(answer, new Date(), mileage),
        })),
        ready.map((f) => ({ category: f.category, service: f.service, date: f.date!, miles: f.miles! })),
      )
      toCar()
    } catch (err) {
      console.error('[CatchUp save]', err)
      setSaving(false)
      setSaveError('Couldn’t save that. Please try again.')
    }
  }

  function foundAnswer(f: Found, label: string, asked: boolean) {
    const clash = f.date && f.miles !== null ? mileageClash({ date: f.date, miles: f.miles }, points) : null
    return (
      <>
        {f.editing ? (
          <>
            <div class="import-row-edit">
              <input
                type="date"
                max={today}
                value={f.date ?? ''}
                aria-label={`${label} date`}
                onChange={(e) => change(f.category, { date: (e.target as HTMLInputElement).value || null })}
              />
              <input
                type="number"
                inputMode="numeric"
                min={0}
                placeholder="Mileage"
                value={f.miles ?? ''}
                aria-label={`${label} mileage`}
                onInput={(e) => {
                  const n = parseNumberInput((e.target as HTMLInputElement).value)
                  change(f.category, { miles: n !== null && n >= 0 ? Math.round(n) : null })
                }}
              />
            </div>
            <button type="button" class="btn-link" onClick={() => remove(f.category)}>
              {asked ? 'Pick a rough date instead' : 'Leave this out'}
            </button>
          </>
        ) : (
          <button
            type="button"
            class="catch-up-fact"
            aria-label={`Change ${label}: ${formatShortDate(f.date!)}, ${formatMiles(f.miles)}`}
            onClick={() => change(f.category, { editing: true })}
          >
            <span>
              {formatShortDate(f.date!)} · {formatMiles(f.miles)}
            </span>
            <span>Change</span>
          </button>
        )}
        {clash && (
          <p class="muted small">
            That’s {clash.kind === 'high' ? 'more' : 'less'} than fits your car’s {formatMiles(clash.than.miles)} on{' '}
            {formatShortDate(clash.than.date)}. Is this the right car?
          </p>
        )}
      </>
    )
  }

  const extras = found.filter((f) => !questions.some((q) => q.category === f.category))

  return (
    <section class="page">
      <PageHeader eyebrow={vehicleLabel(vehicle)} title="When was it last done?">
        <p class="page-header-prose">A rough guess is fine.</p>
      </PageHeader>

      <section class="card">
        {found.length > 0 ? (
          <p class="catch-up-note" role="status">
            <strong>Filled in from your screenshot.</strong> Check it against Carfax before you save.
            {shortened.length > 0 &&
              ` Carfax left some services out of the ${joinAnd(shortened.map(formatShortDate))} visit${shortened.length === 1 ? '' : 's'}.`}
          </p>
        ) : (
          <>
            <p class="catch-up-note">
              <strong>Have Carfax?</strong> One screenshot of your History can fill these in. It’s read on this device
              and never uploaded.
            </p>
            {readError && !reading && (
              <p class="notice notice-error" role="alert">
                {readError}
              </p>
            )}
            {reading ? (
              <p class="catch-up-reading" role="status">
                Reading your screenshot…
              </p>
            ) : (
              <label class="file-picker">
                <input class="sr-only" type="file" accept="image/*" aria-label="Use a screenshot" onChange={onScreenshot} />
                <span class="btn btn-secondary btn-wide file-picker-button">Use a screenshot</span>
              </label>
            )}
          </>
        )}
      </section>

      <section class="card catch-up">
        {questions.map(({ category, label }) => {
          const f = found.find((x) => x.category === category)
          return (
            <fieldset class="chip-field" key={category}>
              <legend>{label}</legend>
              {f ? (
                foundAnswer(f, label, true)
              ) : (
                <div class="choice-chips">
                  {[...ROUGH_ANSWERS, { key: 'unsure' as const, label: 'Not sure' }].map((a) => (
                    <button
                      key={a.key}
                      type="button"
                      class={`choice-chip${rough[category] === a.key ? ' is-on' : ''}`}
                      aria-pressed={rough[category] === a.key}
                      onClick={() => setRough({ ...rough, [category]: a.key })}
                    >
                      {a.label}
                    </button>
                  ))}
                </div>
              )}
            </fieldset>
          )
        })}
        {extras.map((f) => (
          <fieldset class="chip-field" key={f.category}>
            <legend>{CATEGORY_LABELS[f.category]}</legend>
            {foundAnswer(f, CATEGORY_LABELS[f.category], false)}
          </fieldset>
        ))}
        {unfinished && <p class="muted small">Add the missing date or mileage, or that one won’t be saved.</p>}
        {saveError && (
          <p class="notice notice-error" role="alert">
            {saveError}
          </p>
        )}
        <button
          type="button"
          class={`btn ${count ? 'btn-primary' : 'btn-secondary'} btn-wide`}
          disabled={saving || reading}
          onClick={save}
        >
          {saving ? 'Saving…' : count ? `Save ${count} ${count === 1 ? 'answer' : 'answers'}` : 'Skip for now'}
        </button>
      </section>
    </section>
  )
}

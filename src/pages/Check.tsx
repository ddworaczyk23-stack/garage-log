import { useEffect, useRef, useState } from 'preact/hooks'
import { db } from '../db/db'
import { useQuery } from '../db/useQuery'
import { getCurrentMileageEstimate } from '../db/events'
import { getOpenConcerns, openConcern } from '../db/concerns'
import { getVehicleReminders } from '../db/summary'
import {
  PLAYBOOKS,
  getPlaybook,
  resolveStep,
  outcomeToBriefFacts,
  fairRangeText,
  contextualizeOutcome,
  splitLead,
  type Answers,
  type Playbook,
  type PlaybookOutcome,
  type DriveVerdict,
  type TriageContext,
} from '../domain/playbooks'
import { composeBrief } from '../domain/shopBrief'
import { formatMoneyRange } from '../domain/format'
import { CONCERN_PIN, knownReminders, type SignalBand } from '../domain/verdict'
import { vehicleLabel } from '../domain/vehicle'
import { SkeletonPage, EmptyState, PageHeader } from '../components/ui'
import type { Vehicle, Concern, MaintenanceCategory } from '../types'
import { VehicleRow } from '../components/VehicleRow'
import { ChevronRightIcon } from '../components/icons'
import { Collapsible } from '../components/motion/Collapsible'
import { useReducedMotion } from '../motion/hooks'
import { movePage } from '../motion/pageMotion'
import { ConcernList } from '../components/ConcernList'
import { ShopBriefView } from '../components/ShopBriefView'

// ---------------------------------------------------------------------------
// Coast "Start a check" triage flow (Stage 2 — see design/COAST-PLAN.md).
//
// #/check            -> pick a vehicle (auto-skips when there's only one)
// #/check/<id>       -> run the triage flow for that vehicle
//
// The flow reuses Stage 1's road-sign verdict styling (.cv-panel / ruler) and
// the four-signal band vocabulary. Reaching a verdict, the driver can add it to
// the vehicle's list (a synced Concern) or see the shop brief inline. Open
// concerns for the vehicle show at the top so the loop closes here: raise ->
// persists -> shows -> resolve/dismiss clears it.
// ---------------------------------------------------------------------------

const BAND_TONE: Record<SignalBand, { cls: string; tag: string; pin: number; label: string }> = {
  'fix-now': { cls: 'cv-red', tag: 'Verdict · Fix now', pin: CONCERN_PIN['fix-now'], label: 'Fix now' },
  'book-soon': { cls: 'cv-amber', tag: 'Verdict · Book soon', pin: CONCERN_PIN['book-soon'], label: 'Book soon' },
  coast: { cls: 'cv-blue', tag: 'Verdict · You can coast', pin: CONCERN_PIN.coast, label: 'Can coast' },
  // Merged into "Can coast" on screen; the pin still sits furthest right.
  'all-clear': { cls: 'cv-blue', tag: 'Verdict · You can coast', pin: CONCERN_PIN['all-clear'], label: 'Can coast' },
}

// The drive-vs-tow call (Stage 5A). 'tow' is the safety call, so it carries the
// strongest treatment — the red tint the escalation block already uses.
const DRIVE_TONE: Record<DriveVerdict, { cls: string; label: string }> = {
  'drive-ok': { cls: 'is-ok', label: 'Safe to keep driving' },
  'short-trip-only': { cls: 'is-short', label: 'Short trip only — nearest shop' },
  tow: { cls: 'is-tow', label: 'Don’t drive it' },
}

export function Check({ vehicleId }: { vehicleId?: string }) {
  if (vehicleId) return <CheckVehicle vehicleId={vehicleId} />
  return <CheckPicker />
}

// --- vehicle picker --------------------------------------------------------

function CheckPicker() {
  const vehicles = useQuery(() => db.vehicles.orderBy('name').toArray(), [], 'check-vehicles', (v) => v.length > 1)
  if (!vehicles) return <SkeletonPage rows={2} />

  // (Only lists of 2+ are cached, so this always acts on fresh data.)
  // With a single vehicle there's nothing to choose — go straight in.
  if (vehicles.length === 1) return <CheckVehicle vehicleId={vehicles[0].id} only />

  if (vehicles.length === 0) {
    return (
      <section class="page">
        <PageHeader eyebrow="Start a check" title="Which car?" />
        <EmptyState
          title="No vehicles yet"
          hint="Add a car first, then you can run a check on it."
          action={<a class="btn btn-primary" href="#/add-vehicle">Add a car</a>}
        />
      </section>
    )
  }

  return (
    <section class="page chk">
      <PageHeader eyebrow="Start a check" title="Which car?" />
      <div class="chk-choices">
        {vehicles.map((v) => (
          <VehicleRow key={v.id} vehicle={v} href={`#/check/${v.id}`} />
        ))}
      </div>
    </section>
  )
}

// --- the flow --------------------------------------------------------------

interface FlowData {
  vehicle: Vehicle | null
  mileage: number | null
  historyKnown: boolean
  concerns: Concern[]
  /** Stage 5B: overdue/due-soon categories from the engine, for contextualizeOutcome. */
  context: TriageContext
}

/** `only`: there is no other car, so no list to go back to. */
function CheckVehicle({ vehicleId, only = false }: { vehicleId: string; only?: boolean }) {
  const home = `#/check${only ? '' : `/${vehicleId}`}`
  const reduced = useReducedMotion()
  const data = useQuery<FlowData>(
    async () => {
      const [vehicle, mileage, eventCount, concerns, reminders] = await Promise.all([
        db.vehicles.get(vehicleId),
        getCurrentMileageEstimate(vehicleId),
        db.events.where('vehicleId').equals(vehicleId).count(),
        getOpenConcerns(vehicleId),
        getVehicleReminders(vehicleId),
      ])
      const overdueCategories = new Set<MaintenanceCategory>()
      const dueSoonCategories = new Set<MaintenanceCategory>()
      for (const r of knownReminders(reminders)) {
        if (r.status === 'overdue') overdueCategories.add(r.rule.category)
        else if (r.status === 'due-next') dueSoonCategories.add(r.rule.category)
      }
      return {
        vehicle: vehicle ?? null,
        mileage: mileage?.miles ?? null,
        historyKnown: eventCount > 0,
        concerns,
        context: { overdueCategories, dueSoonCategories },
      }
    },
    [vehicleId],
  )

  // Flow state. `answers` drives the resolver; `trail` is the ordered list of
  // answered question ids so Back can pop one at a time.
  const [playbookId, setPlaybookId] = useState<string | null>(null)
  const [answers, setAnswers] = useState<Answers>({})
  const [trail, setTrail] = useState<string[]>([])
  const [showBrief, setShowBrief] = useState(false)
  // Null until "Add to my list" succeeds, then the new concern's id (which
  // also unlocks the link to the standalone shareable brief page).
  const [addedId, setAddedId] = useState<string | null>(null)
  const briefHeadingRef = useRef<HTMLHeadingElement>(null)

  // Hooks stay above the early returns so they run in the same order on
  // every render (the flow state doesn't depend on the loaded data).
  const playbook = playbookId ? getPlaybook(playbookId) : undefined
  const historyDepth = playbook ? trail.length + 1 : 0

  useEffect(() => {
    function onPopState(event: PopStateEvent) {
      // Leaving for another page: that page change plays its own motion.
      if (window.location.hash !== home) return
      const targetDepth = typeof event.state?.chk === 'number' ? event.state.chk : 0
      // Depth 0 is the symptom list (the entry before the first push).
      if (targetDepth === 0) {
        if (playbookId) movePage('pop', 0)
        reset()
        return
      }
      if (targetDepth < historyDepth && trail.length > 0) {
        movePage('pop', 0)
        const last = trail[trail.length - 1]
        setTrail((t) => t.slice(0, -1))
        setAnswers((a) => {
          const next = { ...a }
          delete next[last]
          return next
        })
        setShowBrief(false)
      }
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [historyDepth, trail, playbookId])

  useEffect(() => {
    if (!showBrief) return
    const heading = briefHeadingRef.current
    if (!heading) return
    heading.scrollIntoView({ block: 'start', behavior: reduced ? 'auto' : 'smooth' })
    heading.focus({ preventScroll: true })
  }, [showBrief, reduced])

  if (!data) return <SkeletonPage rows={3} />
  if (!data.vehicle) {
    return (
      <section class="page">
        <EmptyState
          title="Vehicle not found"
          hint="It may have been removed."
          action={<a class="btn" href="#/check">Back to check</a>}
        />
      </section>
    )
  }
  const vehicle = data.vehicle

  function reset() {
    setPlaybookId(null)
    setAnswers({})
    setTrail([])
    setShowBrief(false)
    setAddedId(null)
  }

  function choosePlaybook(pb: Playbook) {
    movePage('push', 0)
    setPlaybookId(pb.id)
    setAnswers({})
    setTrail([])
    setShowBrief(false)
    setAddedId(null)
    history.pushState({ ...history.state, chk: 1 }, '')
  }

  function answer(qid: string, value: string) {
    movePage('push', 0)
    setAnswers((a) => ({ ...a, [qid]: value }))
    setTrail((t) => [...t, qid])
    history.pushState({ ...history.state, chk: trail.length + 2 }, '')
  }


  function back() {
    if (historyDepth > 0) {
      history.back()
      return
    }
    window.location.hash = '#/check'
  }

  function checkSomethingElse() {
    if (historyDepth > 0) {
      history.go(-historyDepth)
      return
    }
    reset()
  }


  // ---- phase: choose a playbook ----
  if (!playbook) {
    return (
      <section class="page chk">
        <PageHeader eyebrow={`Checking ${vehicleLabel(vehicle)}`} title="What’s going on?" prefix={only ? undefined : <FlowTop onBack={back} />}>
          <p class="page-header-prose">Pick what’s closest.</p>
        </PageHeader>
        {data.concerns.length > 0 && (
          <ConcernList vehicle={vehicle} concerns={data.concerns} />
        )}
        <div class="chk-choices">
          {PLAYBOOKS.map((pb) => (
            <button key={pb.id} type="button" class="chk-choice" onClick={() => choosePlaybook(pb)}>
              <span>
                <b>{pb.label}</b>
                <small>{pb.blurb}</small>
              </span>
              <Chevron />
            </button>
          ))}
        </div>
      </section>
    )
  }

  const step = resolveStep(playbook, answers)

  // ---- phase: a question ----
  if (step.kind === 'question') {
    const q = step.question
    return (
      <section class="page chk">
        <PageHeader
          eyebrow={`Checking ${vehicleLabel(vehicle)} · ${q.eyebrow}`}
          title={q.text}
          prefix={<FlowTop onBack={back} steps={stepDots(playbook, answers)} />}
        >
          {q.sub && <p class="page-header-prose">{q.sub}</p>}
        </PageHeader>
        <div class="chk-choices">
          {q.options.map((opt) => (
            <button key={opt.value} type="button" class="chk-choice" onClick={() => answer(q.id, opt.value)}>
              <span>
                <b>{opt.label}</b>
                {opt.hint && <small>{opt.hint}</small>}
              </span>
              <Chevron />
            </button>
          ))}
        </div>
      </section>
    )
  }

  // ---- phase: verdict ----
  // Stage 5B: annotate with engine context (e.g. "your brakes are
  // overdue too") before render. Nothing persisted reads `contextNote`, so
  // this only affects what's shown here.
  const outcome = contextualizeOutcome(step.outcome, data.context)
  const tone = BAND_TONE[outcome.band]
  // The sign carries one message (the first sentence); the why sits under the ruler.
  const { lead, rest } = splitLead(outcome.explanation)
  const why = [outcome.contextNote, rest].filter(Boolean).join(' ')

  async function addToList() {
    const id = await openConcern(vehicle.id, playbook!, outcome, answers)
    setAddedId(id)
  }

  return (
    <section class="page chk">
      <PageHeader eyebrow={`Checking ${vehicleLabel(vehicle)}`} title="Your verdict" prefix={<FlowTop onBack={back} />} />

      <div class={`cv-panel ${tone.cls}`}>
        <div class="cv-inner">
          <div class="cv-tag">{tone.tag}</div>
          <h2 class="cv-headline">{outcome.title}</h2>
          <p class="cv-sentence">{lead}</p>
        </div>
      </div>

      <div class="cv-ruler chk-ruler" role="img" aria-label={`Urgency: ${tone.label}`}>
        <div class="cv-ruler-wrap">
          <div class="cv-ruler-track">
            <i class="cv-red" /><i class="cv-amber" /><i class="cv-blue" />
          </div>
          <div class="cv-ruler-pin" style={`left:${tone.pin}%`} />
        </div>
        <div class="cv-ruler-labels">
          <span class={outcome.band === 'fix-now' ? 'on' : ''}>Fix now</span>
          <span class={outcome.band === 'book-soon' ? 'on' : ''}>Book soon</span>
          <span class={outcome.band === 'coast' || outcome.band === 'all-clear' ? 'on' : ''}>Can coast</span>
        </div>
      </div>

      {why && <p class="chk-why">{why}</p>}

      <DriveCard outcome={outcome} />

      {(outcome.band !== 'fix-now' || !outcome.driveOrTow) && outcome.escalation.length > 0 && (
        <>
          <h3 class="chk-sect">When it becomes urgent</h3>
          <div class="chk-escalate">
            <b>Treat it as “fix now” if:</b>
            <ul>
              {outcome.escalation.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          </div>
        </>
      )}

      {(outcome.cost.shopLow > 0 || outcome.cost.shopHigh > 0) && (
        <>
          <h3 class="chk-sect">What it’ll likely cost</h3>
          <div class="card chk-cost">
            <CostRow what="At an independent shop" amt={fairRangeText(outcome.cost)} strong />
            {outcome.cost.dealerLow != null && (
              <CostRow what="At a dealer" amt={formatMoneyRange(outcome.cost.dealerLow, outcome.cost.dealerHigh!)} />
            )}
            {outcome.cost.diyLow != null && (
              <CostRow what="Doing it yourself — parts" amt={formatMoneyRange(outcome.cost.diyLow, outcome.cost.diyHigh!)} />
            )}
          </div>
        </>
      )}

      {/* The brief opens right where it was asked for, before Details and the
          exit actions. Primary on fix-now / book-soon, secondary otherwise. */}
      <div class="chk-brief-trigger">
        {showBrief ? (
          <>
            <ShopBriefCard
              vehicle={vehicle}
              mileage={data.mileage}
              historyKnown={data.historyKnown}
              outcome={outcome}
              headingRef={briefHeadingRef}
            />
            <button type="button" class="btn-link chk-brief-hide" onClick={() => setShowBrief(false)}>Hide brief</button>
          </>
        ) : (
          <button
            type="button"
            class={`btn ${outcome.band === 'fix-now' || outcome.band === 'book-soon' ? 'btn-primary' : 'btn-secondary'} btn-block`}
            onClick={() => setShowBrief(true)}
          >
            Make my shop brief
          </button>
        )}
      </div>

      <Collapsible title="Details">
        <OutcomeDetails outcome={outcome} />
      </Collapsible>

      <div class="chk-actions">
        {addedId ? (
          <div class="notice notice-ok" role="status">
            Saved. It now counts in {vehicleLabel(vehicle)}’s verdict. <a href={`#/brief/${addedId}`}>Open the shareable brief →</a>
          </div>
        ) : (
          outcome.band !== 'all-clear' && (
            <button type="button" class="btn btn-secondary btn-block" onClick={addToList}>
              Save to {vehicleLabel(vehicle)}’s record
            </button>
          )
        )}
        <button type="button" class="btn-link" onClick={checkSomethingElse}>
          Check something else
        </button>
      </div>

    </section>
  )
}

// --- pieces ----------------------------------------------------------------

/**
 * The action layer (Stage 5A): turns a verdict's what/urgency/cost into the
 * simplest next move. Every field is optional — an uncurated outcome renders
 * fewer cards (or none) rather than blocking, the same discipline the shop
 * brief uses for CATEGORY_BRIEFS. `whatToBring` is deliberately Check-only:
 * it's for the driver, not the shop, so it never reaches the printed brief.
 */
function DriveCard({ outcome }: { outcome: PlaybookOutcome }) {
  const { driveOrTow, escalation } = outcome
  if (!driveOrTow) return null
  const drive = DRIVE_TONE[driveOrTow.verdict]

  return (
    <>
      <h3 class="chk-sect">Your next move</h3>
      {/* On a fix-now verdict the card stays in the red family, so red sign +
          amber card never reads as "not so bad". */}
      <div
        class={`chk-drive ${outcome.band === 'fix-now' ? 'is-tow' : drive.cls}`}
        role={driveOrTow.verdict === 'tow' ? 'alert' : undefined}
      >
        <div class="chk-drive-head">
          <span class="chk-drive-dot" aria-hidden="true" />
          <b>{drive.label}</b>
        </div>
        <p class="chk-drive-note">{driveOrTow.note}</p>
        {outcome.band === 'fix-now' && escalation.length > 0 && (
          <div class="chk-drive-escalation">
            <b>Stop driving if:</b>
            <ul>
              {escalation.map((item) => <li key={item}>{stripTowClause(item)}</li>)}
            </ul>
          </div>
        )}
      </div>
    </>
  )
}

/** Under a "Stop driving if:" label the trailing "— stop driving and arrange
 * a tow" just repeats the label, so drop it there. */
function stripTowClause(item: string): string {
  return item.replace(/\s+—\s+(?:(?:stop driving|stop|pull over) and )?(?:arrange a tow|stop driving)$/i, '')
}

function OutcomeDetails({ outcome }: { outcome: PlaybookOutcome }) {
  const { selfCheck, whatToBring, shopChoice } = outcome
  const hasAny = outcome.likelyCauses.length > 0 || !!selfCheck?.length || !!whatToBring?.length || !!shopChoice
  if (!hasAny) return <p class="muted small">No extra details for this check.</p>

  return (
    <>
      {outcome.likelyCauses.length > 0 && (
        <>
          <h3 class="chk-sect">Most likely</h3>
          <ul class="chk-causes">
            {outcome.likelyCauses.map((cause) => <li key={cause}>{cause}</li>)}
          </ul>
        </>
      )}

      {!!selfCheck?.length && (
        <div class="card chk-action">
          <h4 class="chk-sect">Try this first</h4>
          <ul class="chk-action-list">
            {selfCheck.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        </div>
      )}

      {!!whatToBring?.length && (
        <div class="card chk-action">
          <h4 class="chk-sect">What to bring</h4>
          <ul class="chk-action-list">
            {whatToBring.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        </div>
      )}

      {shopChoice && (
        <div class="card chk-action">
          <h4 class="chk-sect">Where to take it</h4>
          <p class="chk-action-body">{shopChoice}</p>
        </div>
      )}
    </>
  )
}

function ShopBriefCard({
  vehicle,
  mileage,
  historyKnown,
  outcome,
  headingRef,
}: {
  vehicle: Vehicle
  mileage: number | null
  historyKnown: boolean
  outcome: PlaybookOutcome
  headingRef: { current: HTMLHeadingElement | null }
}) {
  // Uses the shared Stage 3 composer (domain/shopBrief.ts) so there's one shop
  // brief in the app; the triage outcome adapts in via outcomeToBriefFacts.
  const brief = composeBrief(vehicle, mileage, outcomeToBriefFacts(outcome), {
    known: historyKnown,
  })
  return <ShopBriefView brief={brief} headingRef={headingRef} />
}

function CostRow({ what, amt, strong }: { what: string; amt: string; strong?: boolean }) {
  return (
    <div class="chk-cost-row">
      <span class="chk-cost-what">{what}</span>
      <span class={`chk-cost-amt${strong ? ' is-strong' : ''}`}>{amt}</span>
    </div>
  )
}

function FlowTop({ onBack, steps }: { onBack: () => void; steps?: boolean[] }) {
  return (
    <div class="chk-flowtop">
      <button type="button" class="back-link chk-back" onClick={onBack}>
        ‹ Back
      </button>
      {steps && (
        <div
          class="chk-steps"
          role="img"
          aria-label={`Step ${Math.min(steps.filter(Boolean).length + 1, steps.length)} of ${steps.length}`}
        >
          {steps.map((done, i) => (
            <i key={i} class={done ? 'done' : ''} />
          ))}
        </div>
      )}
    </div>
  )
}

/** Progress dots: one per applicable question, filled up to the current one. */
function stepDots(pb: Playbook, answers: Answers): boolean[] {
  const applicable = pb.questions.filter((q) => !q.when || q.when(answers))
  return applicable.map((q) => answers[q.id] != null && answers[q.id] !== '')
}

function Chevron() {
  return <ChevronRightIcon class="chk-chevron" />
}

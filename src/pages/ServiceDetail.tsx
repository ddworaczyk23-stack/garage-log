import { useState } from 'preact/hooks'
import { db } from '../db/db'
import { useQuery } from '../db/useQuery'
import { getProjectedMileage, getVehicleReminders } from '../db/summary'
import { serviceVerdict } from '../domain/verdict'
import { formatInterval, formatMiles, formatMoney, formatShortDate } from '../domain/format'
import type { ComputedReminder } from '../domain/reminderEngine'
import { reminderProgress } from '../domain/progress'
import { buildServiceHistory, parseServiceId, type ServiceHistory } from '../domain/serviceHistory'
import { vehicleLabel } from '../domain/vehicle'
import { BulletTrack } from '../components/motion/BulletTrack'
import { EventForm } from '../components/EventForm'
import { EventListItem } from '../components/EventListItem'
import { RuleOverrideEditor } from '../components/RuleOverrideEditor'
import { EmptyState, PageHeader, Sheet, SkeletonPage } from '../components/ui'
import { VerdictPanel } from '../components/VerdictPanel'
import { WarningIcon } from '../components/icons'
import { useReducedMotion } from '../motion/hooks'
import { CATEGORY_LABELS, OVERRIDE_LABELS } from '../types'

// Service detail: one maintenance item on one vehicle (#/service/<vehicleId>:<category>,
// the same id shape as its ReminderRule). The overview re-reads the shared
// getVehicleReminders composition (never re-derives status), and the history
// is every logged visit covering this category, via domain/serviceHistory.
// Works without a rule too (e.g. a repair category), showing history only.

async function loadService(id: string) {
  const parsed = parseServiceId(id)
  if (!parsed) return null
  const vehicle = await db.vehicles.get(parsed.vehicleId)
  if (!vehicle) return null
  const [reminders, events, mileage] = await Promise.all([
    getVehicleReminders(vehicle.id),
    db.events.where('vehicleId').equals(vehicle.id).toArray(),
    getProjectedMileage(vehicle.id),
  ])
  return {
    vehicle,
    category: parsed.category,
    reminder: reminders.find((r) => r.rule.category === parsed.category) ?? null,
    history: buildServiceHistory(events, vehicle.id, parsed.category),
    mileage,
  }
}

interface Fact {
  label: string
  value: string
  detail?: string
}

// What the sign above the card doesn't already say: it gives the time left and
// the last visit, so those are not repeated here.
function scheduleFacts(
  r: ComputedReminder,
  mileage: Awaited<ReturnType<typeof getProjectedMileage>>,
): Fact[] {
  const facts: Fact[] = [
    { label: 'Repeats', value: formatInterval(r.interval.miles, r.interval.months, r.interval.conditionBased) },
  ]
  const known = r.lastDone.date != null || r.lastDone.miles != null
  if (known && r.lastDone.date == null) {
    facts.push({ label: 'Last done', value: formatMiles(r.lastDone.miles) })
  }
  if (known) {
    const due = [
      r.dueAtMiles != null ? formatMiles(r.dueAtMiles) : null,
      r.dueAtDate ? formatShortDate(r.dueAtDate) : null,
    ].filter(Boolean)
    if (due.length) facts.push({ label: 'Next due', value: due.join(' or ') })
    if (r.projectedDueDate && r.projectedDueDate !== r.dueAtDate && r.status !== 'overdue') {
      facts.push({ label: 'Likely date', value: `~${formatShortDate(r.projectedDueDate)}` })
    }
  }
  if (mileage) {
    facts.push(
      mileage.isProjected
        ? {
            label: 'Odometer now',
            value: `~${formatMiles(mileage.miles)}`,
            detail: `${formatMiles(mileage.lastActual.miles)} on ${formatShortDate(mileage.lastActual.asOfDate)}`,
          }
        : { label: 'Odometer', value: formatMiles(mileage.miles), detail: `Read ${formatShortDate(mileage.asOfDate)}` },
    )
  }
  const override = r.rule.override
  // "Not needed" is already the sign's own message.
  if (override && override.kind !== 'not-needed') {
    facts.push({ label: 'Marked as', value: OVERRIDE_LABELS[override.kind], detail: override.note ?? undefined })
  } else if (override?.note) {
    facts.push({ label: 'Note', value: override.note })
  }
  return facts
}

/** "Done about every 12,450 mi. $240 in total, about $40 each time." */
function historySummary(h: ServiceHistory): string {
  const gap =
    h.avgMilesBetween != null
      ? formatMiles(h.avgMilesBetween)
      : h.avgDaysBetween != null
        ? formatGapDays(h.avgDaysBetween)
        : null
  const each = h.count > 1 && h.avgCost != null && h.avgCost !== h.totalCost ? `, about ${formatMoney(Math.round(h.avgCost))} each time` : ''
  return [
    gap && `Done about every ${gap}.`,
    h.totalCost > 0 && `${formatMoney(h.totalCost)} in total${each}.`,
  ]
    .filter(Boolean)
    .join(' ')
}

function formatGapDays(days: number): string {
  if (days < 60) return `${days} days`
  return `${Math.round(days / 30.44)} months`
}

export function ServiceDetail({ id }: { id: string }) {
  const reduced = useReducedMotion()
  const data = useQuery(() => loadService(id), [id])
  const [logging, setLogging] = useState(false)
  const [editingInterval, setEditingInterval] = useState(false)

  if (data === undefined) return <SkeletonPage rows={4} />
  if (data === null) {
    return (
      <section class="page">
        <EmptyState
          title="Service not found"
          hint="The vehicle or item it belonged to may have been removed."
          action={<a class="btn" href="#/vehicles">Back to vehicles</a>}
        />
      </section>
    )
  }

  const { vehicle, category, reminder: r, history, mileage } = data
  const label = r?.rule.label ?? CATEGORY_LABELS[category] ?? category
  const isKnown = r != null && (r.lastDone.date != null || r.lastDone.miles != null)
  const prog = r && isKnown ? reminderProgress(r) : null
  const actionable = r && (r.status === 'overdue' || r.status === 'due-next')
  const facts = r ? scheduleFacts(r, mileage) : []
  const summary = historySummary(history)
  const kind = history.events[0]?.kind ?? 'maintenance'

  return (
    <section class="page sd">
      <a class="back-link" href={`#/vehicle/${vehicle.id}`}>
        ‹ {vehicleLabel(vehicle)}
      </a>

      <PageHeader title={label} />

      {r && (
        // The same road sign as the vehicle verdict, for this one service.
        <div class="cv-card sd-sign">
          <VerdictPanel verdict={serviceVerdict(r)} />
        </div>
      )}

      {r && (
        <section class="card box">
          <div class="box-head">
            <h3>Schedule</h3>
            {!editingInterval && (
              <button type="button" class="btn-link" aria-label="Edit schedule" onClick={() => setEditingInterval(true)}>
                Edit
              </button>
            )}
          </div>
          <div class="box-body">
            {editingInterval ? (
              <RuleOverrideEditor rule={r.rule} showTitle={false} onDone={() => setEditingInterval(false)} />
            ) : (
              <>
                {prog && <BulletTrack pct={prog.pct} zone={prog.zone} reduced={reduced} />}
                <dl class="sd-facts">
                  {facts.map((f) => (
                    <div key={f.label}>
                      <dt>{f.label}</dt>
                      <dd>
                        {f.value}
                        {f.detail && <small>{f.detail}</small>}
                      </dd>
                    </div>
                  ))}
                </dl>
                {r.odometerStale && (
                  <p class="muted small sd-stale">
                    <span class="warning-mark" aria-hidden="true">
                      <WarningIcon />
                    </span>
                    Odometer reading may be out of date. Update it for a sharper estimate.
                  </p>
                )}
              </>
            )}
          </div>
        </section>
      )}

      <div class="sd-actions">
        <button type="button" class="btn btn-primary" onClick={() => setLogging(true)}>
          Log {label.toLowerCase()}
        </button>
        {actionable && (
          <a class="btn btn-secondary" href={`#/brief/${r.rule.id}`}>
            Shop brief
          </a>
        )}
      </div>
      {logging && (
        <Sheet eyebrow={vehicleLabel(vehicle)} title={`Log ${label.toLowerCase()}`} onClose={() => setLogging(false)}>
          <EventForm
            vehicleId={vehicle.id}
            kind={kind}
            initialCategory={category}
            defaultOdometer={mileage?.lastActual.miles}
            onDone={() => setLogging(false)}
            onCancel={() => setLogging(false)}
          />
        </Sheet>
      )}

      <section class="card box">
        <div class="box-head"><h3>History</h3><span class="box-key">{history.count} {history.count === 1 ? 'time' : 'times'} logged</span></div>
        <div class="box-body">
        {summary && <p class="sd-summary">{summary}</p>}
        {history.count === 0 ? (
          <p class="muted small">Nothing logged for this service yet.</p>
        ) : (
          <ul class="list">
            {history.events.map((e) => (
              <EventListItem key={e.id} vehicleId={vehicle.id} event={e} onServicePage={category} />
            ))}
          </ul>
        )}
        {history.events.some((e) => e.category !== category) && (
          <p class="muted small sd-note">
            Includes visits where this was done alongside another service. Their cost counts toward
            that other service, not this one.
          </p>
        )}
        </div>
      </section>
    </section>
  )
}

import type { ComputedReminder } from './reminderEngine'
import { localDateISO } from './format'
import { projectDueDate } from './mileage'
import { SAFETY_CATEGORIES } from './verdict'
import type { MilestoneView } from './milestones'

// Builds an iCalendar (.ics) file of upcoming maintenance so the phone's own
// Calendar app delivers the reminders, with no server. Pure: no DOM, no I/O —
// unit-tested in tests/calendar.test.ts.
//
// Services of one car due within VISIT_WINDOW_DAYS of the first one share one
// all-day event on that FIRST due date (so nothing is ever late), with one alert
// at 9am. Never-logged items are left out: they only have a baseline guess, not
// a real due date.

export interface CalendarItem {
  uid: string
  date: string // YYYY-MM-DD
  title: string
  description: string
  url?: string
  /** True when any service on this date is a safety item (brakes, tires, timing belt). */
  safety?: boolean
  /** Each service in a shared event with its own due date. Absent when there is only one. */
  services?: { date: string; title: string }[]
}

/** How far ahead to export. */
export const CALENDAR_HORIZON_DAYS = 365

/** Services due this many days or less after the first one share its event (David, 2026-12-31: a week at most). */
export const VISIT_WINDOW_DAYS = 7

/** A compact, shareable plain-text list of upcoming calendar items. */
export function calendarText(items: CalendarItem[]): string {
  return items
    .slice()
    .sort(
      (a, b) =>
        calendarTextVehicle(a.title).localeCompare(calendarTextVehicle(b.title)) ||
        a.date.localeCompare(b.date) ||
        a.title.localeCompare(b.title),
    )
    .map((item) => `${formatCalendarTextDate(item.date)} - ${item.title}`)
    .join('\n')
}

function calendarTextVehicle(title: string): string {
  return title.split(':', 1)[0]
}

function formatCalendarTextDate(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  if (!match) return iso
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${iso}T00:00:00Z`),
  )
}

/** One thing coming due for a car, before nearby ones are put in one event. */
export interface DueEntry {
  uid: string
  date: string // YYYY-MM-DD; past only when it still counts, see visitCalendarItems
  label: string
  /** Shown in brackets after the label, e.g. "due at 45,000 mi". */
  detail?: string
  estimated: boolean
  safety?: boolean
  hash: string
}

/**
 * The calendar date an item comes due: the earlier of its date-based due date
 * and the mileage projection. The engine projects no date once the miles have
 * run out, so with `annualMileage` the day they ran out is worked out here.
 * Null for items with neither.
 */
export function reminderDueDate(r: ComputedReminder, asOf: Date, annualMileage = 0): string | null {
  if (r.status === 'not-applicable') return null
  const byMiles = r.projectedDueDate ?? ranOutOn(r.milesRemaining, annualMileage, asOf)
  const dates = [r.dueAtDate, byMiles].filter((d): d is string => !!d)
  return dates.length ? dates.sort()[0] : null
}

function ranOutOn(milesRemaining: number | null, annualMileage: number, asOf: Date): string | null {
  if (milesRemaining == null || milesRemaining > 0 || annualMileage <= 0) return null
  return addDays(localDateISO(asOf), Math.round((milesRemaining / annualMileage) * 365))
}

/** A car's logged services as due entries, already due ones included. */
export function reminderEntries(reminders: ComputedReminder[], asOf: Date, annualMileage = 0): DueEntry[] {
  const out: DueEntry[] = []
  for (const r of reminders) {
    // Never-logged items only have a baseline guess, not a real due date.
    if (r.lastDone.date == null && r.lastDone.miles == null) continue
    const date = reminderDueDate(r, asOf, annualMileage)
    if (!date) continue
    out.push({
      uid: `${r.rule.vehicleId}:${date}@garage-log`,
      date,
      label: r.rule.label,
      detail: r.dueAtMiles != null ? `due at ${r.dueAtMiles.toLocaleString()} mi` : undefined,
      estimated: r.dueAtDate !== date,
      safety: SAFETY_CATEGORIES.has(r.rule.category),
      hash: `#/service/${r.rule.id}`,
    })
  }
  return out
}

/**
 * The next milestone checkup as a due entry, dated by projecting the miles left
 * at the vehicle's average rate. The app calls a checkup due 3,000 miles early
 * (MILESTONE_DUE_WINDOW), so a due one keeps its date here too, or its reminder
 * would vanish months before its day. Null when done, skipped or unprojectable.
 */
export function milestoneEntry(
  vehicleId: string,
  next: MilestoneView | null,
  annualMileage: number,
  asOf: Date,
): DueEntry | null {
  if (!next || (next.state !== 'upcoming' && next.state !== 'due') || next.milesAway == null) return null
  const date = projectDueDate(next.milesAway, annualMileage, asOf) ?? ranOutOn(next.milesAway, annualMileage, asOf)
  if (!date) return null
  return {
    uid: `${vehicleId}:milestone-${next.miles}@garage-log`,
    date,
    label: next.name,
    detail: `whole-vehicle checkup at ${next.miles.toLocaleString()} mi, ${next.totalCount} items`,
    estimated: true,
    hash: `#/milestone/${vehicleId}/${next.miles}`,
  }
}

/**
 * One car's calendar events. Entries are walked in date order: each event starts
 * at the first one left and takes in everything due within VISIT_WINDOW_DAYS.
 *
 * An event whose day has passed stays put while a service in it is still ahead.
 * Otherwise an ignored visit would come back the next morning as a new event,
 * with a new alert, for the services left in it. That only holds when the date
 * was announced back then, so past entries count only when they fall after
 * `changedOn`: the car's newest reading or service, or the day the calendar was
 * switched on if that is later. Without it, nothing past counts.
 */
export function visitCalendarItems(
  vehicle: { id: string; name: string; changedOn?: string },
  entries: DueEntry[],
  asOf: Date,
  appUrl?: string,
): CalendarItem[] {
  const today = localDateISO(asOf)
  const last = addDays(today, CALENDAR_HORIZON_DAYS)
  const visits: DueEntry[][] = []
  for (const e of entries.slice().sort((a, b) => a.date.localeCompare(b.date))) {
    if (e.date > last) continue
    if (e.date < today && !(vehicle.changedOn && e.date > vehicle.changedOn)) continue
    const visit = visits[visits.length - 1]
    if (visit && e.date <= addDays(visit[0].date, VISIT_WINDOW_DAYS)) visit.push(e)
    else visits.push([e])
  }
  return visits
    .filter((visit) => visit[visit.length - 1].date >= today)
    .map((visit) => visitItem(vehicle, visit, appUrl))
}

function visitItem(vehicle: { id: string; name: string }, visit: DueEntry[], appUrl?: string): CalendarItem {
  const [first] = visit
  const shared = visit.length > 1
  const title = (e: DueEntry) => `${vehicle.name}: ${e.label}${e.estimated ? ' (est.)' : ''}`
  const line = (e: DueEntry) => {
    const detail = [shared && `by ${formatCalendarTextDate(e.date)}`, e.detail].filter(Boolean).join(', ')
    return detail ? `${e.label} (${detail})` : e.label
  }
  const estimated = visit.some((e) => e.date === first.date && e.estimated)
  return {
    uid: shared ? `${vehicle.id}:${first.date}@garage-log` : first.uid,
    date: first.date,
    title: shared
      ? `${vehicle.name}: ${first.label} + ${visit.length - 1} more${estimated ? ' (est.)' : ''}`
      : title(first),
    description: [
      ...visit.map(line),
      visit.some((e) => e.estimated)
        ? `${shared ? 'Dates' : 'Date'} estimated from your average mileage.`
        : null,
    ]
      .filter(Boolean)
      .join('\n'),
    url: appUrl ? `${appUrl}${shared ? `#/vehicle/${vehicle.id}` : first.hash}` : undefined,
    safety: visit.some((e) => e.safety),
    ...(shared ? { services: visit.map((e) => ({ date: e.date, title: title(e) })) } : {}),
  }
}

// --- Phone alerts (store app) -----------------------------------------------

export interface LocalAlert {
  id: number
  title: string
  body: string
  at: Date
  /** In-app route to open on tap, e.g. `#/service/veh-1:oil-change`. */
  hash?: string
}

/** iOS keeps at most 64 pending local notifications; leave headroom. */
export const MAX_LOCAL_ALERTS = 60

/**
 * The same items as the calendar, as on-device alerts at 9am on the due day
 * (matching the .ics VALARM). Drops alerts whose 9am has already passed and
 * keeps the earliest MAX_LOCAL_ALERTS. Ids are positional: the caller cancels
 * every pending alert before scheduling this set.
 */
export function localAlerts(items: CalendarItem[], asOf: Date): LocalAlert[] {
  return items
    .map((it) => ({ it, at: new Date(`${it.date}T09:00:00`) }))
    .filter(({ at }) => at > asOf)
    .sort((a, b) => a.at.getTime() - b.at.getTime())
    .slice(0, MAX_LOCAL_ALERTS)
    .map(({ it, at }, i) => ({
      id: i + 1,
      title: it.title,
      body: it.description,
      at,
      hash: it.url?.includes('#') ? it.url.slice(it.url.indexOf('#')) : undefined,
    }))
}

// --- iCalendar serialization ------------------------------------------------

function escapeText(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')
}

/** RFC 5545 line folding: max 75 octets per line, continuation lines start with a space. */
function fold(line: string): string {
  const bytes = new TextEncoder().encode(line)
  if (bytes.length <= 75) return line
  const out: string[] = []
  let current = ''
  let size = 0
  for (const ch of line) {
    const n = new TextEncoder().encode(ch).length
    const limit = out.length === 0 ? 75 : 74 // continuation lines carry a leading space
    if (size + n > limit) {
      out.push(current)
      current = ''
      size = 0
    }
    current += ch
    size += n
  }
  out.push(current)
  return out.join('\r\n ')
}

function compactDate(iso: string): string {
  return iso.replace(/-/g, '')
}

function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00`)
  d.setDate(d.getDate() + days)
  return localDateISO(d)
}

function stamp(asOf: Date): string {
  return asOf.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
}

export function buildCalendar(items: CalendarItem[], asOf: Date): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Garage Log//Maintenance reminders//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:Car maintenance',
  ]
  for (const it of items) {
    lines.push(
      'BEGIN:VEVENT',
      `UID:${it.uid}`,
      `DTSTAMP:${stamp(asOf)}`,
      `DTSTART;VALUE=DATE:${compactDate(it.date)}`,
      `DTEND;VALUE=DATE:${compactDate(addDays(it.date, 1))}`,
      `SUMMARY:${escapeText(it.title)}`,
      `DESCRIPTION:${escapeText(it.description)}`,
      ...(it.url ? [`URL:${it.url}`] : []),
      'TRANSP:TRANSPARENT',
      // All-day events start at midnight: PT9H = 9am on the due day.
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escapeText(it.title)}`,
      'TRIGGER:PT9H',
      'END:VALARM',
      'END:VEVENT',
    )
  }
  lines.push('END:VCALENDAR')
  return lines.map(fold).join('\r\n') + '\r\n'
}

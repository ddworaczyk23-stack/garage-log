import { roughDate } from './catchUp'
import { PRICE_NOTE, pricesFor, type RepairPrice } from './repairPrices'
import type { ComputedReminder } from './reminderEngine'
import type { MaintenanceCategory, Vehicle } from '../types'
import type { SignalBand } from './verdict'
import { itemBand } from './verdict'
import { formatMiles, formatMoneyRange, formatShortDate, localDateISO } from './format'

// ---------------------------------------------------------------------------
// Coast shop brief (Stage 3 of design/COAST-PLAN.md) — the "show this at the
// counter" composer. Pure text assembly: vehicle + mileage + item facts in,
// a structured ShopBrief out; the page (Stage 3 UI, after Stage 2 lands)
// only renders fields, it never writes copy.
//
// Two entry points:
//   - composeBrief(vehicle, miles, facts)   — generic; Stage 2's triage
//     concerns adapt into BriefFacts with a one-line mapper (the playbook
//     research already carries symptom/request text per branch).
//   - briefFromReminder(vehicle, miles, r)  — works TODAY from any engine
//     reminder, no concerns table needed (a due item is a scheduled brief).
// No DOM, no Dexie, no I/O — unit-tested in tests/shopBrief.test.ts.
// ---------------------------------------------------------------------------

/** The facts a brief is written from. Everything optional degrades gracefully. */
export interface BriefFacts {
  /** Item name as the owner knows it, e.g. "Front brakes — grinding". */
  title: string
  band: SignalBand
  /** Owner-language symptom summary ("Customer reports …" is added here). */
  symptom?: string | null
  /** The "please inspect X and report Y" instruction, mechanic-language. */
  request?: string | null
  likelyCause?: string | null
  /** Sourced average prices, one per possible repair. Empty or absent = show none. */
  prices?: RepairPrice[]
  /** Set when `prices` are for work the job could lead to, not the job itself. */
  pricesTitle?: string
  /** "Treat it as fix-now if …" bullets. */
  escalationTriggers?: string[]
  /** Add-ons a decent shop might reasonably suggest alongside this job. */
  reasonableIfSuggested?: string[]
  /** Common upsells that are fine to decline today. */
  fineToDecline?: string[]
}

export interface BriefHistory {
  /** True when the app actually knows when this was last done. */
  known: boolean
  lastDoneDate?: string | null
  lastDoneMiles?: number | null
  /** Set when that date is only the owner's rough answer (ReminderRule). */
  guessFrom?: string
}

export interface ShopBrief {
  /** "2020 Ford F-150 STX" (nickname deliberately NOT used — shops need the car). */
  vehicleLine: string
  /** "84,231 mi · prepared Jul 15, 2026" (em-dash mileage when unknown). */
  metaLine: string
  title: string
  band: SignalBand
  symptom: string
  request: string
  /** Sourced average prices, one per possible repair. Empty when none. */
  prices: RepairPrice[]
  /** Heading over `prices` when they are not for the job itself. */
  pricesTitle?: string
  reasonableIfSuggested: string[]
  fineToDecline: string[]
  /** Unknown-history caveats the shop should hear, possibly empty. */
  historyNotes: string[]
  escalationTriggers: string[]
  /** "Quotes above this range deserve a written explanation…" etc. */
  footerNote: string
}

/** Per-category brief content for schedule-driven items (briefFromReminder).
 * Categories without an entry fall back to GENERIC_* below — a brief is never
 * blocked on missing curation. Prices come only from repairPrices.ts; a
 * category without `prices` has none we can source, and the brief shows none. */
const CATEGORY_BRIEFS: Partial<
  Record<
    MaintenanceCategory,
    Pick<BriefFacts, 'request' | 'reasonableIfSuggested' | 'fineToDecline' | 'prices' | 'pricesTitle'>
  >
> = {
  'oil-change': {
    request:
      'Oil and filter change to the factory spec. Please note the oil weight used on the invoice.',
    reasonableIfSuggested: ['Tire rotation while it’s on the lift', 'Topping off washer fluid'],
    fineToDecline: ['Engine or injection “flush” services', 'Cabin air filter at shop markup. It’s a cheap DIY'],
  },
  'tire-rotation': {
    request: 'Rotate tires per the factory pattern. Please report tread depth per corner (in 32nds).',
    reasonableIfSuggested: ['Balancing if a vibration was noted'],
    fineToDecline: ['Alignment without a symptom (pulling, uneven wear)'],
    prices: pricesFor(['tire-rotation']),
  },
  'wheel-alignment': {
    prices: pricesFor(['alignment']),
  },
  'brake-inspection': {
    request:
      'Inspect pads and rotors on both axles. Please report pad thickness in millimeters and rotor condition before replacing anything.',
    reasonableIfSuggested: ['Brake fluid flush if it’s over 3 years old'],
    fineToDecline: ['Caliper replacement without evidence of sticking or uneven wear'],
    // No price for the inspection itself: no source names one. What it can turn
    // into has one, listed apart.
    prices: pricesFor(['brake-pads', 'brake-rotors']),
    pricesTitle: 'If it needs parts',
  },
  'brake-fluid': {
    request: 'Flush and replace brake fluid to spec. Please confirm fluid type on the invoice.',
    reasonableIfSuggested: ['Brake inspection while the wheels are off'],
    fineToDecline: [],
  },
  coolant: {
    request: 'Drain and refill coolant to the factory spec. Please confirm the coolant type used.',
    reasonableIfSuggested: ['Pressure test if any loss or smell was noted'],
    fineToDecline: ['Additional “system flush” chemicals beyond the drain-and-fill'],
  },
  'cvt-fluid': {
    request:
      'CVT fluid drain and fill with the manufacturer-specified fluid only. Please confirm the exact fluid on the invoice.',
    reasonableIfSuggested: [],
    fineToDecline: ['A generic “transmission flush”. CVTs want a drain-and-fill with the exact spec fluid'],
  },
  'transmission-fluid': {
    request:
      'Transmission fluid service with the manufacturer-specified fluid. Please confirm the exact fluid on the invoice.',
    reasonableIfSuggested: [],
    fineToDecline: ['A pressure flush on an old, never-serviced transmission. Ask for a drain-and-fill instead'],
    prices: pricesFor(['transmission-fluid']),
  },
  'engine-air-filter': {
    request: 'Replace the engine air filter.',
    reasonableIfSuggested: [],
    fineToDecline: ['“While we’re in there” induction cleaning services'],
    prices: pricesFor(['engine-air-filter']),
  },
  'cabin-air-filter': {
    request: 'Replace the cabin air filter.',
    reasonableIfSuggested: [],
    fineToDecline: [],
    prices: pricesFor(['cabin-filter']),
  },
  'spark-plugs': {
    request:
      'Replace spark plugs with the factory-specified plugs. Please note the plug part number on the invoice.',
    reasonableIfSuggested: ['Replacing boots/coils only if one shows a misfire or damage'],
    fineToDecline: ['A full coil set “preventively” with no misfire history'],
    prices: pricesFor(['spark-plugs']),
  },
  'timing-belt': {
    prices: pricesFor(['timing-belt']),
  },
  'serpentine-belt': {
    prices: pricesFor(['drive-belt']),
  },
  'differential-fluid': {
    prices: pricesFor(['differential-fluid']),
  },
  'battery-check': {
    request: 'Load-test the battery and check charging voltage. Please report the test numbers.',
    reasonableIfSuggested: ['Cleaning corroded terminals'],
    fineToDecline: ['Replacement if the load test passes'],
    prices: pricesFor(['battery-test']),
  },
}

const GENERIC_REQUEST =
  'Please confirm this service is actually needed at the current mileage, and share what you find before doing any additional work.'
const GENERIC_DECLINE = 'Anything not on this brief. Happy to hear about it, but please quote it separately.'

const FOOTER_WITH_PRICES = 'Quotes well above these deserve a written explanation of what else was found.'
const FOOTER_NO_RANGE = 'Please provide a written estimate before starting work.'

function vehicleLine(v: Vehicle): string {
  // The seeded vehicles carry the trim inside `model` ("F-150 STX") as well as
  // in `trim`, so only append trim when the model doesn't already end with it.
  const trim = v.trim && !v.model.toLowerCase().endsWith(v.trim.toLowerCase()) ? v.trim : null
  return [v.year, v.make, v.model, trim].filter(Boolean).join(' ')
}

function metaLine(currentMiles: number | null, preparedDate: string): string {
  return `${currentMiles != null ? formatMiles(currentMiles) : 'mileage not on file'} · prepared ${formatShortDate(preparedDate)}`
}

/** Generic composer — Stage 2's triage results map into BriefFacts directly. */
export function composeBrief(
  vehicle: Vehicle,
  currentMiles: number | null,
  facts: BriefFacts,
  history: BriefHistory = { known: false },
  preparedDate: string = localDateISO(new Date()),
): ShopBrief {
  const prices = facts.prices ?? []

  const historyNotes: string[] = []
  if (!history.known) {
    historyNotes.push(
      'Service history for this item is unknown. Please verify condition before replacing parts, and report what you find.',
    )
  } else if (history.guessFrom != null && history.lastDoneDate) {
    historyNotes.push(`Last done ${roughDate(history.lastDoneDate, history.guessFrom)} (owner's estimate, no record).`)
  } else if (history.lastDoneDate || history.lastDoneMiles != null) {
    historyNotes.push(
      `Last done ${history.lastDoneDate ? formatShortDate(history.lastDoneDate) : ''}${
        history.lastDoneDate && history.lastDoneMiles != null ? ' at ' : ''
      }${history.lastDoneMiles != null ? formatMiles(history.lastDoneMiles) : ''}.`.trim(),
    )
  }

  return {
    vehicleLine: vehicleLine(vehicle),
    metaLine: metaLine(currentMiles, preparedDate),
    title: facts.title,
    band: facts.band,
    symptom: facts.symptom?.trim() || 'No symptom, scheduled maintenance.',
    request: facts.request?.trim() || GENERIC_REQUEST,
    prices,
    pricesTitle: facts.pricesTitle,
    reasonableIfSuggested: facts.reasonableIfSuggested ?? [],
    fineToDecline: [...(facts.fineToDecline ?? []), GENERIC_DECLINE],
    historyNotes,
    escalationTriggers: facts.escalationTriggers ?? [],
    footerNote: prices.length > 0 ? FOOTER_WITH_PRICES : FOOTER_NO_RANGE,
  }
}

/** The brief as plain text — for navigator.share / clipboard. Same fields the
 * page renders, so the shared text never diverges from the screen. */
export function briefToText(b: ShopBrief): string {
  const lines: string[] = [
    `SHOP BRIEF: ${b.vehicleLine}`,
    b.metaLine,
    '',
    `Item: ${b.title}`,
    `Symptom: ${b.symptom}`,
    `Please: ${b.request}`,
  ]
  if (b.prices.length) {
    lines.push('', `${b.pricesTitle ?? 'Average prices'}:`, ...b.prices.map((p) => `- ${p.label}: ${formatMoneyRange(p.low, p.high)}`), PRICE_NOTE, '')
  }
  for (const n of b.historyNotes) lines.push(n)
  if (b.reasonableIfSuggested.length) lines.push('', 'Fair if suggested:', ...b.reasonableIfSuggested.map((s) => `- ${s}`))
  if (b.fineToDecline.length) lines.push('', 'Fine to decline today:', ...b.fineToDecline.map((s) => `- ${s}`))
  lines.push('', b.footerNote, 'Generated by Coast')
  return lines.join('\n')
}

/**
 * A brief straight from an engine reminder — the "book this due item" path
 * that needs no triage concern. The symptom line is the schedule itself.
 */
export function briefFromReminder(
  vehicle: Vehicle,
  currentMiles: number | null,
  r: ComputedReminder,
  preparedDate: string = localDateISO(new Date()),
): ShopBrief {
  const band = itemBand(r) ?? 'coast'
  const curated = CATEGORY_BRIEFS[r.rule.category]

  const dueBits: string[] = []
  if (r.milesRemaining != null) {
    dueBits.push(
      r.milesRemaining <= 0
        ? `${formatMiles(Math.abs(r.milesRemaining))} past due`
        : `due in ${formatMiles(r.milesRemaining)}`,
    )
  }
  if (r.daysRemaining != null) {
    dueBits.push(r.daysRemaining <= 0 ? `${Math.abs(r.daysRemaining)} days past due` : `due in ${r.daysRemaining} days`)
  }

  const known = r.lastDone.date != null || r.lastDone.miles != null

  return composeBrief(
    vehicle,
    currentMiles,
    {
      title: r.rule.label,
      band,
      symptom: `Scheduled maintenance${dueBits.length ? `: ${dueBits.join(', ')}` : ''}.`,
      request: curated?.request,
      reasonableIfSuggested: curated?.reasonableIfSuggested,
      fineToDecline: curated?.fineToDecline,
      prices: curated?.prices,
      pricesTitle: curated?.pricesTitle,
    },
    { known, lastDoneDate: r.lastDone.date, lastDoneMiles: r.lastDone.miles, guessFrom: r.rule.lastDoneGuessFrom },
    preparedDate,
  )
}

// "When was it last done?", asked once after a car is added. Pure: turns a
// rough answer, or one Carfax screenshot, into the last date and mileage each
// reminder starts from. Saving lives in db/catchUp.ts.

import { localDateISO } from './format'
import type { ParsedServiceRow } from './importHistory'
import { isNotApplicable, resolveLastDone } from './reminderStatus'
import type { MaintenanceCategory, ReminderRule } from '../types'

/** The jobs most people can answer for, and that come due most often. */
const ASK_ABOUT: { category: MaintenanceCategory; label: string }[] = [
  { category: 'oil-change', label: 'Oil change' },
  { category: 'tire-rotation', label: 'Tire rotation' },
  { category: 'brake-inspection', label: 'Brakes checked' },
]

/** Only what this car's schedule tracks (no oil on an electric car) and that
 * nobody has answered yet. */
export function catchUpQuestions(rules: ReminderRule[]) {
  return ASK_ABOUT.filter(({ category }) => {
    const rule = rules.find((r) => r.category === category)
    if (rule === undefined || isNotApplicable(rule)) return false
    // Also covers an answer given on the schedule step, which is kept as an override.
    const last = resolveLastDone(rule)
    return last.date === null && last.miles === null
  })
}

export type RoughAnswer = 'month' | 'quarter' | 'half' | 'year' | 'older'

/** `about` is the middle of the range, `upTo` its far end, in months. */
const ROUGH: Record<RoughAnswer, { label: string; about: number; upTo: number | null }> = {
  month: { label: 'This month', about: 0.5, upTo: 1 },
  quarter: { label: '1 to 3 mo ago', about: 2, upTo: 3 },
  half: { label: '3 to 6 mo ago', about: 4.5, upTo: 6 },
  year: { label: '6 to 12 mo ago', about: 9, upTo: 12 },
  older: { label: 'Over a year', about: 18, upTo: null },
}
export const ROUGH_ANSWERS = (Object.keys(ROUGH) as RoughAnswer[]).map((key) => ({
  key,
  label: ROUGH[key].label,
}))

/** ReminderRule.lastDoneGuessFrom for "over a year": any real record beats it. */
export const LONG_AGO = '0000-01-01'

/** A rough answer in words: never a day or mileage nobody gave. */
export function roughDate(date: string, guessFrom: string): string {
  if (guessFrom === LONG_AGO) return 'over a year ago'
  const d = new Date(`${date}T00:00:00`)
  return `around ${d.toLocaleDateString('en-US', { month: 'short', year: 'numeric' })}`
}

const DAYS_PER_MONTH = 365.25 / 12

export interface RoughBaseline {
  date: string
  /** Null when Coast has no mileage for the car to count back from. */
  miles: number | null
  guessFrom: string
}

export function roughBaseline(
  answer: RoughAnswer,
  today: Date,
  mileage: { miles: number; annualMileage: number } | null,
): RoughBaseline {
  const { about, upTo } = ROUGH[answer]
  const monthsAgo = (months: number) => {
    const d = new Date(today)
    d.setDate(d.getDate() - Math.round(months * DAYS_PER_MONTH))
    return localDateISO(d)
  }
  return {
    date: monthsAgo(about),
    miles: mileage && Math.max(0, Math.round(mileage.miles - (mileage.annualMileage * about) / 12)),
    guessFrom: upTo === null ? LONG_AGO : monthsAgo(upTo),
  }
}

export interface FoundService {
  category: MaintenanceCategory
  service: string
  date: string
  /** Null when Carfax had none ("Not reported"): the user is asked. */
  miles: number | null
}

/** The newest visit for each service in a screenshot, plus the dates of visits
 * Carfax shortened ("and 1 more service"). Older repeats are left out: a
 * reminder only needs the last one. */
export function latestServices(rows: ParsedServiceRow[], today: string) {
  const newest = new Map<MaintenanceCategory, FoundService>()
  const shortened: string[] = []
  for (const { date, miles, service, category, hidden } of rows) {
    // A date in the future is a misread.
    if (!date || date > today) continue
    if (hidden && !shortened.includes(date)) shortened.push(date)
    if (!category) continue
    const have = newest.get(category)
    if (!have || date > have.date) newest.set(category, { category, service, date, miles })
  }
  return { found: [...newest.values()], shortened }
}

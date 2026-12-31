// Pure parser + category matcher for the service-history importer. No Dexie, no
// DOM — turns pasted lines (e.g. a Carfax Car Care service history) into
// structured rows the import screen reviews before anything is written. The
// impure side (creating events) lives in db/importHistory.ts.

import { CATEGORY_LABELS, type MaintenanceCategory } from '../types'

export interface ParsedServiceRow {
  /** ISO YYYY-MM-DD, or null when no date was found on the line. */
  date: string | null
  /** Odometer in miles, or null when none was found. */
  miles: number | null
  /** The service description text (line with date/mileage stripped out). */
  service: string
  /** Best-guess maintenance category, or null when nothing matched. */
  category: MaintenanceCategory | null
  /** Carfax shortened the visit ("and 1 more service"): something is missing. */
  hidden?: boolean
}

// Keyword → category rules, tried in order (first match wins). Order matters:
// more specific phrases come before broader ones (cabin air before air filter,
// brake fluid before brakes, oil after the filters).
const CATEGORY_RULES: { re: RegExp; category: MaintenanceCategory }[] = [
  { re: /cabin\s*air|cabin\s*filter|in-?cabin|pollen filter/i, category: 'cabin-air-filter' },
  { re: /air\s*filter|engine air/i, category: 'engine-air-filter' },
  { re: /fuel filter/i, category: 'fuel-filter' },
  { re: /oil (and|&) filter|oil change|changed oil|lube.*oil|oil.*chang/i, category: 'oil-change' },
  // Tire work — specific tire actions before the generic rotation/alignment
  // fallbacks so "new tires"/"balance" aren't swallowed as a rotation.
  { re: /new tires?|replace.*tires?|tires?.*replace|mount(ed)?.*tires?|installed tires?|tire replacement/i, category: 'tire-replacement' },
  { re: /tire.*rotat|rotat.*tire|rotate/i, category: 'tire-rotation' },
  { re: /balance.*tires?|tires?.*balance|wheel balance|road force/i, category: 'tire-balancing' },
  { re: /tire.*(inspect|pressure|tread|condition)|inspect.*tires?/i, category: 'tire-inspection' },
  { re: /wheel align|alignment/i, category: 'wheel-alignment' },
  { re: /spark plug/i, category: 'spark-plugs' },
  { re: /timing belt/i, category: 'timing-belt' },
  { re: /serpentine|drive belt|accessory belt|v-?belt/i, category: 'serpentine-belt' },
  { re: /power steering/i, category: 'power-steering-fluid' },
  { re: /coolant|antifreeze|radiator flush/i, category: 'coolant' },
  { re: /brake fluid/i, category: 'brake-fluid' },
  { re: /brake|brakes|pad(s)?\b|rotor/i, category: 'brake-inspection' },
  { re: /\bcvt\b/i, category: 'cvt-fluid' },
  { re: /transmission|trans fluid|\batf\b/i, category: 'transmission-fluid' },
  { re: /transfer case/i, category: 'transfer-case-fluid' },
  { re: /differential|\bdiff\b|axle/i, category: 'differential-fluid' },
  { re: /battery|charging system/i, category: 'battery-check' },
  { re: /wiper/i, category: 'wiper-blades' },
  {
    re: /multi-?point|maintenance inspection|pre-?purchase inspection|pre-?delivery inspection|inspection completed/i,
    category: 'multi-point-inspection',
  },
]

/** Map a free-text service description to a maintenance category, or null. */
export function mapServiceToCategory(service: string): MaintenanceCategory | null {
  for (const { re, category } of CATEGORY_RULES) {
    if (re.test(service)) return category
  }
  return null
}

/** ALL categories a description matches, in rule order, deduped. A single
 * free-text line ("oil change, multi-point inspection, battery test") can name
 * several services at once — this captures them all so they can become one
 * multi-category event instead of only the first match. */
export function mapServiceToCategories(service: string): MaintenanceCategory[] {
  const out: MaintenanceCategory[] = []
  for (const { re, category } of CATEGORY_RULES) {
    if (re.test(service) && !out.includes(category)) out.push(category)
  }
  return out
}

// Priority for choosing a grouped visit's PRIMARY (headline) category: real
// services rank above inspections/checks/filters, so a visit that did an oil
// change plus a multi-point inspection is titled "Engine oil & filter", not
// "Multi-point inspection". Any category not listed sorts last.
const PRIMARY_PRIORITY: MaintenanceCategory[] = [
  'oil-change',
  'transmission-fluid',
  'cvt-fluid',
  'timing-belt',
  'spark-plugs',
  'coolant',
  'brake-fluid',
  'tire-replacement',
  'serpentine-belt',
  'fuel-filter',
  'differential-fluid',
  'transfer-case-fluid',
  'power-steering-fluid',
  'tire-rotation',
  'tire-balancing',
  'wheel-alignment',
  'brake-inspection',
  'battery-check',
  'engine-air-filter',
  'cabin-air-filter',
  'wiper-blades',
  'tire-inspection',
  'multi-point-inspection',
  'other',
]

/** Pick the headline category from a set (highest PRIMARY_PRIORITY rank). */
export function primaryCategoryOf(categories: MaintenanceCategory[]): MaintenanceCategory {
  return [...categories].sort((a, b) => rankOf(a) - rankOf(b))[0]
}

function rankOf(c: MaintenanceCategory): number {
  const i = PRIMARY_PRIORITY.indexOf(c)
  return i === -1 ? PRIMARY_PRIORITY.length : i
}

/** One shop visit after grouping: a primary category + the extras it also
 * covered, ready to become a single multi-category MaintenanceEvent. */
export interface ImportVisit {
  date: string
  miles: number
  category: MaintenanceCategory
  additionalCategories: MaintenanceCategory[]
  service: string
}

export interface VisitRow {
  date: string
  miles: number
  categories: MaintenanceCategory[]
  service: string
}

/**
 * Group rows that share the same date AND mileage into a single visit (one real
 * shop stop = one entry), unioning their categories. The most significant
 * category becomes the primary; the rest become additionalCategories. This is
 * why a Valvoline stop that lists oil change + multi-point + battery on separate
 * Carfax lines imports as ONE event tagged with all three. Rows keep their input
 * order; ties within a visit preserve first-seen order.
 */
export function groupIntoVisits(rows: VisitRow[]): ImportVisit[] {
  const order: string[] = []
  const byVisit = new Map<
    string,
    { date: string; miles: number; cats: MaintenanceCategory[]; services: string[] }
  >()

  for (const row of rows) {
    const key = `${row.date}|${row.miles}`
    let visit = byVisit.get(key)
    if (!visit) {
      visit = { date: row.date, miles: row.miles, cats: [], services: [] }
      byVisit.set(key, visit)
      order.push(key)
    }
    for (const c of row.categories) if (!visit.cats.includes(c)) visit.cats.push(c)
    if (row.service && !visit.services.includes(row.service)) visit.services.push(row.service)
  }

  return order.map((key) => {
    const v = byVisit.get(key)!
    const primary = primaryCategoryOf(v.cats)
    return {
      date: v.date,
      miles: v.miles,
      category: primary,
      additionalCategories: v.cats.filter((c) => c !== primary),
      service: v.services.join(' · '),
    }
  })
}

const DATE_MDY = /\b(\d{1,2})\/(\d{1,2})\/(\d{4}|\d{2})\b/
const DATE_ISO = /\b(\d{4})-(\d{2})-(\d{2})\b/
// "Jun 23, 2026", "June 23 2026", "Sept. 3, 2025"
const DATE_NAMED =
  /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/i
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

function toISO(line: string): { iso: string; matched: string } | null {
  const iso = line.match(DATE_ISO)
  if (iso) return checkedDate(iso[1], iso[2], iso[3], iso[0])
  const mdy = line.match(DATE_MDY)
  if (mdy) return checkedDate(mdy[3].length === 2 ? `20${mdy[3]}` : mdy[3], mdy[1], mdy[2], mdy[0])
  const named = line.match(DATE_NAMED)
  if (named) {
    const month = MONTHS.indexOf(named[1].toLowerCase()) + 1
    return checkedDate(named[3], String(month), named[2], named[0])
  }
  return null
}

/** Null for a date that can't exist (13/45/2026), so a misread is never saved. */
function checkedDate(y: string, m: string, d: string, matched: string) {
  const daysInMonth = new Date(Date.UTC(Number(y), Number(m), 0)).getUTCDate()
  if (Number(m) < 1 || Number(m) > 12 || Number(d) < 1 || Number(d) > daysInMonth) return null
  return { iso: `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`, matched }
}

// A comma-grouped number (95,170) or a bare 3–7 digit run, optionally followed
// by "mi". With an explicit "mi" suffix even short numbers count. Bare numbers
// go down to 3 digits so a legitimate low odometer (e.g. a break-in service at
// 850 mi) isn't dropped; 1–2 digit tokens stay excluded since those are almost
// always quantities ("4 tires") rather than an odometer.
const MILES_WITH_UNIT = /(\d{1,3}(?:,\d{3})+|\d+)\s*(?:miles|mi)\b\.?/i
const MILES_BARE = /\b(\d{1,3}(?:,\d{3})+|\d{3,7})\b/

function extractMiles(text: string): { miles: number; matched: string } | null {
  const withUnit = text.match(MILES_WITH_UNIT)
  if (withUnit) return { miles: Number(withUnit[1].replace(/,/g, '')), matched: withUnit[0] }
  const bare = text.match(MILES_BARE)
  if (bare) return { miles: Number(bare[1].replace(/,/g, '')), matched: bare[0] }
  return null
}

function cleanService(text: string): string {
  return text
    .replace(/\b(odometer|date|services? performed|miles|mi)\b/gi, ' ')
    .replace(/[|\t,]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s\-–—:]+|[\s\-–—:]+$/g, '')
    .trim()
}

// Page furniture that ends the current record's service list.
const CARFAX_BOUNDARY = /\(https:\/\//i
const CARFAX_CHROME =
  /^(edit record|add service record|add note|upload receipts|view receipt|add record|invite shop|back to top|rate service|something wrong|get help|products|resources|about us|contact us|learn more|dashboard|service history|maintenance schedule|repair costs|garage|download our|used cars|shop the app|carfax|terms of use|privacy|ad choices|your privacy|©)/i
// The Carfax app's buttons under a visit. A picture reader puts both on one line,
// with stray marks where the icons are.
const APP_BUTTONS = /\b(upload receipts?|rate service)\b/i
const MORE_SERVICES = /^and (\d+) more services?\b/i
// Print headers and footers ("7/10/26, 9:01 PM", "5/9", a bare address). A page
// can break in the middle of a visit, so these are skipped without ending it.
const PAGE_BREAK = /^(\d+\/\d+|https?:\/\/\S+|.*\b\d{1,2}:\d{2}\s*[ap]m\b.*)$/i
const LABELS = /\b(date|odometer|not reported)\b:?/gi
const SERVICES_LABEL = /\bservices (?:performed|completed)\b:?/i
// Carfax words every service as something done. A shop's name has no such word,
// which is what tells "Take 5 Oil Change" (a shop) from "Oil changed".
const DONE_WORD =
  /\b(changed|replaced|cleaned|checked|rotated|balanced|performed|inspected|completed|flushed|installed|mounted|serviced|repaired|tested|adjusted|aligned|reset|added|filled|topped|lubricated|updated|issued|renewed|recommended|reported|passed)\b/i

/**
 * Parse pasted text into service rows. Reads three shapes, mixed or not:
 *  - CARFAX: shop, "Date", <date>, "Odometer", <miles>, "Services Performed"
 *    (the app says "Services Completed"), then one service per line. Labels may
 *    share a line with their values.
 *  - STACKED: the same without labels. A line holding only a date (and maybe
 *    a mileage) covers the lines under it.
 *  - ONE PER LINE: `date, miles, service`, in any order, any separator.
 * A value that can't be read stays null, never borrowed from another visit, and
 * the review step asks for it. Noise maps to a null category and isn't imported.
 */
export function parseHistoryText(text: string): ParsedServiceRow[] {
  const labelled = SERVICES_LABEL.test(text)
  const rows: ParsedServiceRow[] = []
  let date: string | null = null
  let miles: number | null = null
  let inServices = false
  let ended = false // the current visit already listed its services
  let nameFirst = labelled // visits open with a shop name
  let sawHeader = false
  let odometerNext = false
  let tail = 0 // rows added since the last header, for spotting a shop name

  // The lines just above a new visit can be its shop's name, already read as
  // services of the visit before. Leave those for the user to categorize.
  const uncategorizeShopName = () => {
    if (!nameFirst) return
    const most = Math.min(tail, labelled ? 3 : 1)
    for (let i = rows.length - 1; i >= rows.length - most; i--) {
      if (DONE_WORD.test(rows[i].service)) break
      rows[i].category = null
    }
  }
  const startHeader = () => {
    if (ended) {
      uncategorizeShopName()
      date = null
      miles = null
      ended = false
    }
    tail = 0
    inServices = false
    sawHeader = true
  }
  const addRow = (service: string, d: string | null, m: number | null) =>
    rows.push({ date: d, miles: m, service, category: mapServiceToCategory(service) })

  for (const raw of text.split(/\r?\n/)) {
    let line = raw.trim()
    if (!line || PAGE_BREAK.test(line)) continue
    if (CARFAX_BOUNDARY.test(line) || CARFAX_CHROME.test(line) || APP_BUTTONS.test(line)) {
      date = null
      miles = null
      inServices = false
      ended = false
      tail = 0
      continue
    }

    const label = line.match(SERVICES_LABEL)
    const head = label ? line.slice(0, label.index) : line
    const hit = toISO(head)
    const labelledMiles = odometerNext || /\bodometer\b/i.test(head)
    odometerNext = /\bodometer\b:?\s*$/i.test(head)
    const afterDate = hit ? head.replace(hit.matched, ' ') : head
    // A bare number is only a mileage next to a date, after "Odometer", or alone
    // with a comma. Otherwise it's part of a service ("4 tires replaced").
    const unit = afterDate.match(MILES_WITH_UNIT)
    const milesHit =
      hit || labelledMiles || unit || /^\d{1,3}(,\d{3})+$/.test(afterDate.trim())
        ? extractMiles(afterDate)
        : null
    const rest = (milesHit ? afterDate.replace(milesHit.matched, ' ') : afterDate)
      .replace(LABELS, ' ')
      .replace(/^[\s|,:·•\-–—]+|[\s|,:·•\-–—]+$/g, '')

    const isHeader =
      !rest || (labelled && hit !== null && (!inServices || milesHit !== null))
    if (isHeader) {
      if (hit || milesHit || head.trim()) startHeader()
      if (hit) {
        // A second date with nothing listed in between is another visit.
        if (date !== null) miles = null
        date = hit.iso
      }
      if (milesHit) miles = milesHit.miles
    } else if (!labelled && hit) {
      // A whole record on one line.
      const service = cleanService(rest)
      if (service) addRow(service, hit.iso, milesHit ? milesHit.miles : null)
      date = null
      miles = null
      ended = false
      tail = 0
      continue
    }

    if (label) {
      inServices = true
      line = line.slice(label.index! + label[0].length).trim()
      if (!line) continue
    } else if (isHeader) {
      continue
    }

    if (labelled ? inServices : date !== null) {
      ended = true
      if (/^vehicle serviced$/i.test(line)) continue // Carfax's generic header
      const more = line.match(MORE_SERVICES)
      if (more) {
        const service = `${more[1]} more service${more[1] === '1' ? '' : 's'} not shown`
        rows.push({ date, miles, service, category: null, hidden: true })
      } else {
        addRow(line, date, miles)
      }
      tail++
    } else if (!labelled && !sawHeader) {
      nameFirst = true
    }
  }
  return rows
}

/** A row is ready to import when it has a date, a mileage, and a category. */
export function isImportable(row: ParsedServiceRow): boolean {
  return row.date !== null && row.miles !== null && row.category !== null
}

/** Distinct categories that a set of rows would establish a baseline for. */
export function baselineCategories(rows: ParsedServiceRow[]): string[] {
  const set = new Set<string>()
  for (const r of rows) {
    if (r.category) set.add(CATEGORY_LABELS[r.category])
  }
  return [...set].sort()
}

/** The parts of a logged service that decide whether a row repeats it. */
export interface LoggedService {
  date: string
  category?: MaintenanceCategory
  additionalCategories?: MaintenanceCategory[]
}

/** True when everything the row names is already logged for that day. Mileage is
 * left out on purpose: a hand-typed one is often a few miles off Carfax's. */
export function isAlreadyLogged(row: ParsedServiceRow, logged: LoggedService[]): boolean {
  if (!row.date || !row.category) return false
  const have = new Set<MaintenanceCategory>()
  for (const e of logged) {
    if (e.date !== row.date) continue
    if (e.category) have.add(e.category)
    for (const c of e.additionalCategories ?? []) have.add(c)
  }
  return [row.category, ...mapServiceToCategories(row.service)].every((c) => have.has(c))
}

/** Carfax's dashboard shows time left ("2 Months Left"), not past services. */
export function looksLikeCarfaxDashboard(text: string): boolean {
  return /\b(days?|months?|years?) left\b|tread life remaining|dashboard score/i.test(text)
}

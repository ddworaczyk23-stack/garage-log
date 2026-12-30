// How long Coast takes to open, step by step, on this device. Settings shows
// it, so a slow phone can say which step is slow. Nothing leaves the phone.
//
// Every step is written down the moment it happens, so an opening that never
// finishes still shows where it stopped. OPENING_SCRIPT runs from index.html,
// before any of Coast's own code (vite.config.ts). Keep this file free of imports.

const KEY = 'coast-openings'
const KEEP = 5

/** In the order they happen. */
export const STEPS = ['page', 'code', 'database', 'cars', 'done'] as const
export type Step = (typeof STEPS)[number]

/** Milliseconds from the tap on the icon to the end of each step. */
export interface Opening {
  at: number
  /** The page came from the copy on the phone, not over the internet. */
  saved?: boolean
  /** Coast was put in the background before it had opened, so the times mean little. */
  left?: boolean
  steps: Partial<Record<Step, number>>
}

export const OPENING_SCRIPT = `(function(){try{var l=JSON.parse(localStorage.getItem('${KEY}')||'[]');l.unshift({at:Date.now(),saved:!!(navigator.serviceWorker&&navigator.serviceWorker.controller),steps:{page:Math.round(performance.now())}});localStorage.setItem('${KEY}',JSON.stringify(l.slice(0,${KEEP})))}catch(e){}})()`

export function openings(): Opening[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(list) ? list.filter((o) => o && typeof o.at === 'number' && o.steps) : []
  } catch {
    return []
  }
}

function change(edit: (now: Opening) => void): void {
  try {
    const list = openings()
    if (!list[0]) return
    edit(list[0])
    localStorage.setItem(KEY, JSON.stringify(list))
  } catch {
    // Storage refused: Coast opens the same, just without times.
  }
}

/** Only the first time counts: the database can open again later on. */
export function markStep(step: Step): void {
  change((now) => {
    now.steps[step] ??= Math.round(performance.now())
    if (document.hidden) now.left = true
  })
}

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`

const STEP_NAMES: Record<Step, string> = {
  page: 'page',
  code: 'app',
  database: 'database',
  cars: 'cars',
  done: 'opening screen',
}

/** "2.4 s: page 0.2 s, app 0.4 s, …", each step on its own, not added up. */
export function describeOpening({ steps, saved, left }: Opening): string {
  let last = 0
  const parts: string[] = []
  for (const step of [...STEPS].sort((a, b) => (steps[a] ?? Infinity) - (steps[b] ?? Infinity))) {
    const end = steps[step]
    if (end === undefined) continue
    parts.push(`${STEP_NAMES[step]} ${seconds(end - last)}`)
    last = end
  }
  const missing = STEPS.find((step) => steps[step] === undefined)
  const total = missing ? `Did not finish, waiting for ${STEP_NAMES[missing]}` : seconds(last)
  return [`${total}: ${parts.join(', ')}`, saved === false && 'from the internet', left && 'was in the background']
    .filter(Boolean)
    .join(', ')
}

/** Which browser runs Coast here: the same phone can have it in two. Most of
 *  them also call themselves Chrome or Safari, so those come last. */
export function browserName(agent: string): string {
  const names: [string, string][] = [
    ['SamsungBrowser', 'Samsung Internet'], ['EdgA?', 'Edge'], ['OPR', 'Opera'], ['Firefox', 'Firefox'],
    ['CriOS', 'Chrome'], ['Chrome', 'Chrome'], ['Version', 'Safari'],
  ]
  for (const [pattern, name] of names) {
    const version = agent.match(new RegExp(`${pattern}/(\\d+)`))?.[1]
    if (version) return `${name} ${version}`
  }
  return 'Unknown browser'
}

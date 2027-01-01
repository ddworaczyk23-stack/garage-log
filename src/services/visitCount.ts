import { localDateISO } from '../domain/format'

// The anonymous visit counter (worker/push/src/visits.ts): once a day, this
// device tells Coast's server "opened today", plus "first time ever" once.
// Nothing else is sent: no id, no car, no page. The last day counted stays
// here, which is how the server can do without knowing who anyone is.

const KEY = 'gl_visit_counted'
const SITE = 'https://ddworaczyk23-stack.github.io'

let busy = false

export async function countVisit(today = localDateISO(new Date())): Promise<void> {
  const base = import.meta.env.VITE_PUSH_URL as string | undefined
  // Global Privacy Control: a browser setting that asks sites not to track.
  const optedOut = (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl
  if (!base || busy || optedOut || location.origin !== SITE) return
  busy = true
  try {
    const last = localStorage.getItem(KEY)
    if (last === today) return
    const res = await fetch(`${base.replace(/\/+$/, '')}/visit${last ? '' : '?new=1'}`, {
      method: 'POST',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    })
    if (res.ok) localStorage.setItem(KEY, today)
  } catch {
    // No signal, or no storage: the next time Coast opens will do.
  } finally {
    busy = false
  }
}

/** Count now, and when a Coast left open overnight is looked at again. */
export function startVisitCount(): void {
  void countVisit()
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void countVisit()
  })
}

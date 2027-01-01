// Coast's anonymous visit counter. It lives in this Worker only because the
// Worker and its database already exist; it shares nothing with notifications.
//
//   POST /visit        the app was opened on a device, at most once a day each
//   POST /visit?new=1  the same, and that device had never been counted before
//   GET  /visits       the totals as a page. Anyone with the link can read it.
//
// A visit adds 1 to today's row. Nothing says who or what it came from: no id,
// no address, no cookie, no car. The app decides "once a day" on the device
// (src/services/visitCount.ts), so the totals are a good guess, not proof.

import { callerKey, newYorkNow, type D1Like } from './index'

export interface VisitDay {
  day: string
  opens: number
  fresh: number
}

export interface VisitStore {
  add(day: string, fresh: boolean): Promise<void>
  recent(days: number): Promise<VisitDay[]>
  totals(): Promise<{ opens: number; fresh: number }>
}

/** Cloudflare's rate limit binding. It keeps addresses in memory, never in the database. */
export interface Limiter {
  limit(opts: { key: string }): Promise<{ success: boolean }>
}

/** Counting stops here each day, so a flood can't use up the database notifications need. */
export const MAX_VISITS_PER_DAY = 20_000

export function visitStore(db: D1Like): VisitStore {
  return {
    async add(day, fresh) {
      const n = fresh ? 1 : 0
      await db
        .prepare(
          'INSERT INTO visits (day, opens, fresh) VALUES (?, 1, ?) ' +
            `ON CONFLICT(day) DO UPDATE SET opens = opens + 1, fresh = fresh + ? WHERE opens < ${MAX_VISITS_PER_DAY}`,
        )
        .bind(day, n, n)
        .run()
    },
    async recent(days) {
      const rows = await db
        .prepare('SELECT day, opens, fresh FROM visits ORDER BY day DESC LIMIT ?')
        .bind(days)
        .all<VisitDay>()
      return rows.results
    },
    async totals() {
      const row = await db
        .prepare('SELECT SUM(opens) AS opens, SUM(fresh) AS fresh FROM visits')
        .first<{ opens: number | null; fresh: number | null }>()
      return { opens: row?.opens ?? 0, fresh: row?.fresh ?? 0 }
    },
  }
}

// Only the live site counts, so a copy running on a computer never does.
const SITE = 'https://ddworaczyk23-stack.github.io'

/** Answers /visit and /visits; null for any other address. */
export async function handleVisits(
  req: Request,
  store: VisitStore,
  limiter?: Limiter,
  now = Date.now(),
): Promise<Response | null> {
  const url = new URL(req.url)
  if (url.pathname !== '/visit' && url.pathname !== '/visits') return null
  const method = url.pathname === '/visit' ? 'POST' : 'GET'
  if (req.method !== method) return new Response('Method not allowed', { status: 405 })
  if (method === 'POST' && req.headers.get('Origin') !== SITE) return new Response('Forbidden', { status: 403 })

  const headers = { 'Access-Control-Allow-Origin': SITE }
  if (await limited(limiter, callerKey(req))) return new Response('Too many requests', { status: 429, headers })

  if (method === 'POST') {
    await store.add(newYorkNow(now).date, url.searchParams.get('new') === '1')
    return new Response(null, { status: 204, headers })
  }
  const [recent, totals] = [await store.recent(30), await store.totals()]
  return new Response(page(recent, totals, newYorkNow(now).date), {
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' },
  })
}

/** A missing or broken limiter never stops the counting. */
async function limited(limiter: Limiter | undefined, key: string): Promise<boolean> {
  if (!limiter) return false
  try {
    return !(await limiter.limit({ key })).success
  } catch (err) {
    console.error('rate limiter failed', err)
    return false
  }
}

const count = (n: number) => n.toLocaleString('en-US')
const dayName = (day: string) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' })

function page(recent: VisitDay[], totals: { opens: number; fresh: number }, today: string): string {
  const now = recent.find((d) => d.day === today)
  const rows = recent.map((d) => `<tr><td>${dayName(d.day)}</td><td>${count(d.opens)}</td><td>${count(d.fresh)}</td></tr>`).join('')
  return `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Coast visits</title>
<style>
  :root { color-scheme: light dark; }
  body { max-width: 30rem; margin: 0 auto; padding: 24px 20px; font: 16px/1.45 system-ui, sans-serif; }
  h1 { font-size: 1.5rem; margin: 0 0 16px; }
  dl { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin: 0 0 24px; }
  div { display: flex; flex-direction: column-reverse; justify-content: flex-end; }
  dd { margin: 0; font-size: 1.75rem; font-weight: 700; }
  table { width: 100%; border-collapse: collapse; }
  th, td { padding: 8px 0; text-align: right; border-bottom: 1px solid #8884; font-variant-numeric: tabular-nums; }
  th:first-child, td:first-child { text-align: left; }
</style>
<h1>Coast visits</h1>
<dl>
  <div><dt>Today</dt><dd>${count(now?.opens ?? 0)}</dd></div>
  <div><dt>All visits</dt><dd>${count(totals.opens)}</dd></div>
  <div><dt>Devices</dt><dd>${count(totals.fresh)}</dd></div>
</dl>
${recent.length ? `<table><thead><tr><th>Day</th><th>Visits</th><th>New devices</th></tr></thead><tbody>${rows}</tbody></table>` : '<p>No visits counted yet.</p>'}
<p>One visit is one device on one day, however often Coast is opened. Someone with a phone and a laptop counts as two devices. Days are Eastern time.</p>
</html>`
}

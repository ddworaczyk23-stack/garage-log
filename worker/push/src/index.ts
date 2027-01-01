// Coast push: a tiny Cloudflare Worker that remembers which devices turned
// notifications on and sends them a Web Push. Like the calendar feed Worker it
// holds no maintenance data: the app only ever asks it to "send my device a
// test". Real reminders (later) will send a title/body the app builds.
//
//   POST   /sub/<id>        Bearer <key>; body = the browser's PushSubscription JSON.
//                           First POST claims the id; later ones refresh the subscription.
//   DELETE /sub/<id>        Bearer <key>   ("Turn off")
//   POST   /sub/<id>/test   Bearer <key>   sends one test notification to that device
//   PUT    /sub/<id>/alerts Bearer <key>   replaces that device's due-date alerts
//
// The anonymous visit counter (/visit, /visits) is in visits.ts.
//
// A cron trigger runs hourly; at 9am Eastern (DST-aware) it sends every alert
// whose date has arrived and hasn't been sent. See `sendDueAlerts`.
//
// id and key are 32 random bytes, base64url (43 chars), made on the device.
// Only sha256(key) is stored. Writes and sends are capped per client IP per
// hour with an exact D1 counter (same approach as worker/calendar-feed).

import { handleVisits, visitStore, type Limiter } from './visits'
import { b64urlDecode, isAllowedEndpoint, sendPush, type PushMessage, type PushSubscriptionRecord, type VapidKeys } from './webpush'

export interface SubRecord extends PushSubscriptionRecord {
  keyHash: string
  updated: string
}

/** One due-date alert as the app uploads it. `key` is the app's stable uid. */
export interface AlertInput {
  key: string
  date: string // YYYY-MM-DD, the device's local date
  title: string
  body: string
  /** In-app route to open on tap, like "#/vehicle/veh-1". May be empty. */
  hash: string
}

export interface DueAlert extends AlertInput {
  subId: string
  sub: SubRecord
}

/** Storage seam: D1 in production, SQLite in tests. */
export interface SubStore {
  /** Replace a device's alerts, keeping `sent` for alerts whose key and date are unchanged. */
  replaceAlerts(subId: string, alerts: AlertInput[]): Promise<void>
  /**
   * Unsent alerts dated in [from, to] with their subscriptions, in sending order:
   * devices that have received one before, then those that fail least, then one
   * alert per device before anyone's second. At most MAX_PER_RUN per push address.
   */
  dueAlerts(from: string, to: string): Promise<DueAlert[]>
  markSent(subId: string, key: string): Promise<void>
  /** Undo markSent, when the push didn't go out after all. */
  markUnsent(subId: string, key: string): Promise<void>
  /** Remember whether this device's push address accepted a notification. */
  noteSend(subId: string, ok: boolean): Promise<void>
  /** Drop alerts dated before `date`. */
  pruneAlerts(date: string): Promise<void>
  get(id: string): Promise<SubRecord | null>
  put(id: string, rec: SubRecord): Promise<void>
  delete(id: string): Promise<void>
  hits(ip: string, hour: number): Promise<number>
  addHit(ip: string, hour: number): Promise<void>
  pruneHits(beforeHour: number): Promise<void>
}

// Minimal D1 surface, so the Worker needs no @cloudflare/workers-types.
interface D1Statement {
  bind(...values: unknown[]): D1Statement
  first<T>(): Promise<T | null>
  all<T>(): Promise<{ results: T[] }>
  run(): Promise<unknown>
}
export interface D1Like {
  prepare(sql: string): D1Statement
  /** Runs the statements in order as ONE transaction: all apply, or none do. */
  batch(statements: D1Statement[]): Promise<unknown>
}

export interface Env {
  DB: D1Like
  VAPID_PUBLIC_KEY: string
  VAPID_PRIVATE_KEY: string
  VAPID_SUBJECT: string
  VISIT_LIMIT?: Limiter
}

/** Test seam: how a message is delivered (returns the push service's status). */
export type Sender = (sub: PushSubscriptionRecord, message: PushMessage) => Promise<number>

const ID = /^[A-Za-z0-9_-]{43}$/
const B64 = /^[A-Za-z0-9_-]{16,128}$/
/** Subscribing happens rarely, and tests are a human tapping a button. */
export const WRITES_PER_HOUR = 60
/** Most alerts one device may hold, and the length caps for their text. */
export const MAX_ALERTS = 60
const MAX_TEXT = 200
/** Largest request body read. The biggest real one (60 alerts) is well under this. */
export const MAX_BODY_BYTES = 128 * 1024
/** Notifications one device gets in a single morning run. */
export const MAX_PER_RUN = 5
/**
 * Sends in one run, all devices together. Cloudflare's free plan stops a run at
 * 50 outside requests; past that every send would fail, whoever it is for. What
 * is left over goes out in the next hourly run.
 */
export const MAX_SENDS_PER_RUN = 45

export function d1Store(db: D1Like): SubStore {
  return {
    async get(id) {
      const row = await db
        .prepare('SELECT key_hash, endpoint, p256dh, auth, updated FROM subs WHERE id = ?')
        .bind(id)
        .first<{ key_hash: string; endpoint: string; p256dh: string; auth: string; updated: string }>()
      return row
        ? { keyHash: row.key_hash, endpoint: row.endpoint, p256dh: row.p256dh, auth: row.auth, updated: row.updated }
        : null
    },
    async put(id, rec) {
      await db
        .prepare(
          'INSERT INTO subs (id, key_hash, endpoint, p256dh, auth, updated) VALUES (?, ?, ?, ?, ?, ?) ' +
            'ON CONFLICT(id) DO UPDATE SET endpoint = excluded.endpoint, p256dh = excluded.p256dh, ' +
            'auth = excluded.auth, updated = excluded.updated, ' +
            // A new push address has to prove itself again.
            'proven = CASE WHEN endpoint = excluded.endpoint THEN proven ELSE 0 END, ' +
            'fails = CASE WHEN endpoint = excluded.endpoint THEN fails ELSE 0 END',
        )
        .bind(id, rec.keyHash, rec.endpoint, rec.p256dh, rec.auth, rec.updated)
        .run()
    },
    async delete(id) {
      await db.prepare('DELETE FROM subs WHERE id = ?').bind(id).run()
      await db.prepare('DELETE FROM alerts WHERE sub_id = ?').bind(id).run()
    },
    async replaceAlerts(subId, alerts) {
      const prior = await db
        .prepare('SELECT key, date FROM alerts WHERE sub_id = ? AND sent = 1')
        .bind(subId)
        .all<{ key: string; date: string }>()
      const sent = new Set(prior.results.map((r) => `${r.key}|${r.date}`))
      // One transaction: a failure part-way leaves the old list untouched
      // instead of a device with half (or none) of its alerts.
      await db.batch([
        db.prepare('DELETE FROM alerts WHERE sub_id = ?').bind(subId),
        ...alerts.map((a) =>
          db
            .prepare('INSERT INTO alerts (sub_id, key, date, title, body, hash, sent) VALUES (?, ?, ?, ?, ?, ?, ?)')
            .bind(subId, a.key, a.date, a.title, a.body, a.hash, sent.has(`${a.key}|${a.date}`) ? 1 : 0),
        ),
      ])
    },
    async dueAlerts(from, to) {
      const rows = await db
        .prepare(
          'SELECT * FROM (SELECT a.sub_id, a.key, a.date, a.title, a.body, a.hash, ' +
            's.key_hash, s.endpoint, s.p256dh, s.auth, s.updated, s.proven, s.fails, ' +
            // Counted per push address, so one phone signed up many times is still one phone.
            'ROW_NUMBER() OVER (PARTITION BY s.endpoint ORDER BY a.date, a.key) AS turn ' +
            'FROM alerts a JOIN subs s ON s.id = a.sub_id ' +
            'WHERE a.sent = 0 AND a.date >= ? AND a.date <= ?) ' +
            `WHERE turn <= ${MAX_PER_RUN} ORDER BY proven DESC, fails, turn, date, key LIMIT 500`,
        )
        .bind(from, to)
        .all<{
          sub_id: string; key: string; date: string; title: string; body: string; hash: string
          key_hash: string; endpoint: string; p256dh: string; auth: string; updated: string
        }>()
      return rows.results.map((r) => ({
        subId: r.sub_id,
        key: r.key,
        date: r.date,
        title: r.title,
        body: r.body,
        hash: r.hash,
        sub: { keyHash: r.key_hash, endpoint: r.endpoint, p256dh: r.p256dh, auth: r.auth, updated: r.updated },
      }))
    },
    async markSent(subId, key) {
      await db.prepare('UPDATE alerts SET sent = 1 WHERE sub_id = ? AND key = ?').bind(subId, key).run()
    },
    async markUnsent(subId, key) {
      await db.prepare('UPDATE alerts SET sent = 0 WHERE sub_id = ? AND key = ?').bind(subId, key).run()
    },
    async noteSend(subId, ok) {
      await db
        .prepare(`UPDATE subs SET ${ok ? 'proven = 1, fails = 0' : 'fails = fails + 1'} WHERE id = ?`)
        .bind(subId)
        .run()
    },
    async pruneAlerts(date) {
      await db.prepare('DELETE FROM alerts WHERE date < ?').bind(date).run()
    },
    async hits(ip, hour) {
      const row = await db
        .prepare('SELECT n FROM write_hits WHERE ip = ? AND hour = ?')
        .bind(ip, hour)
        .first<{ n: number }>()
      return row?.n ?? 0
    },
    async addHit(ip, hour) {
      await db
        .prepare(
          'INSERT INTO write_hits (ip, hour, n) VALUES (?, ?, 1) ' +
            'ON CONFLICT(ip, hour) DO UPDATE SET n = n + 1',
        )
        .bind(ip, hour)
        .run()
    },
    async pruneHits(beforeHour) {
      await db.prepare('DELETE FROM write_hits WHERE hour < ?').bind(beforeHour).run()
    },
  }
}

function allowedOrigin(origin: string | null): string | null {
  if (!origin) return null
  if (origin === 'https://ddworaczyk23-stack.github.io') return origin
  if (/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin)) return origin
  return null
}

function cors(origin: string | null): Record<string, string> {
  const ok = allowedOrigin(origin)
  return ok
    ? {
        'Access-Control-Allow-Origin': ok,
        'Access-Control-Allow-Methods': 'POST, PUT, DELETE',
        'Access-Control-Allow-Headers': 'Authorization, Content-Type',
        Vary: 'Origin',
      }
    : {}
}

async function sha256(s: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/**
 * Who a limit counts. One home or phone holds a whole block of IPv6 addresses (a
 * /64, the first four groups) and can use a new one for every request, so the
 * block counts as one caller. Same as callerKey in worker/calendar-feed.
 */
export function callerKey(req: Request): string {
  const ip = req.headers.get('CF-Connecting-IP') ?? 'unknown'
  if (!ip.includes(':') || ip.includes('.')) return ip
  const [head, tail] = ip.toLowerCase().split('::')
  const groups = head ? head.split(':') : []
  if (tail !== undefined) {
    const end = tail ? tail.split(':') : []
    while (groups.length + end.length < 8) groups.push('0')
    groups.push(...end)
  }
  return `${groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '')).join(':')}::/64`
}

function bearer(req: Request): string | null {
  const m = /^Bearer (\S+)$/.exec(req.headers.get('Authorization') ?? '')
  return m && ID.test(m[1]) ? m[1] : null
}

/** The fixed text of the test notification. Phones add "from Coast" themselves, so no title says Coast. */
export const TEST_MESSAGE: PushMessage = {
  title: 'Test notification',
  body: 'Notifications are working on this phone.',
  url: './',
}

/** A browser's p256dh is an uncompressed P-256 point (65 bytes, 0x04...) and auth is 16 bytes. */
function validKeys(p256dh: string, auth: string): boolean {
  try {
    const p = b64urlDecode(p256dh)
    return p.length === 65 && p[0] === 4 && b64urlDecode(auth).length === 16
  } catch {
    return false
  }
}

const DATE = /^\d{4}-\d{2}-\d{2}$/

/** Validate an uploaded alert list; null if it isn't one. Text is trimmed to a safe length. */
export function cleanAlerts(raw: unknown): AlertInput[] | null {
  if (!Array.isArray(raw) || raw.length > MAX_ALERTS) return null
  const out: AlertInput[] = []
  const seen = new Set<string>()
  for (const a of raw) {
    if (!a || typeof a !== 'object') return null
    const { key, date, title, body, hash } = a as Record<string, unknown>
    if (typeof key !== 'string' || !key || key.length > 200) return null
    if (seen.has(key)) continue // keys are unique per device; a repeat would fail the whole replace
    seen.add(key)
    if (typeof date !== 'string' || !DATE.test(date)) return null
    if (typeof title !== 'string' || typeof body !== 'string') return null
    if (hash !== undefined && typeof hash !== 'string') return null
    out.push({
      key,
      date,
      title: title.slice(0, MAX_TEXT),
      body: body.slice(0, MAX_TEXT),
      hash: typeof hash === 'string' && /^#\/[\w\-/%.:]*$/.test(hash) ? hash : '',
    })
  }
  return out
}

/** The calendar date and hour right now in New York (handles daylight saving). */
export function newYorkNow(now: number): { date: string; hour: number } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/New_York',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(new Date(now))
      .map((p) => [p.type, p.value]),
  )
  return { date: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour) }
}

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

/**
 * The body as text, or null once it passes MAX_BODY_BYTES. Stops reading there,
 * so a huge request never sits in memory. Counts real bytes, because a
 * Content-Length header can be missing or wrong.
 */
async function readBody(req: Request): Promise<string | null> {
  if (!req.body) return ''
  const reader = req.body.getReader()
  const decoder = new TextDecoder()
  let size = 0
  let text = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return text + decoder.decode()
    size += value.byteLength
    if (size > MAX_BODY_BYTES) {
      await reader.cancel()
      return null
    }
    text += decoder.decode(value, { stream: true })
  }
}

/** Alerts older than this many days are dropped unsent instead of arriving late. */
const CATCH_UP_DAYS = 2
/** Mornings are 9:00 to 11:59 Eastern: the cron runs hourly, so a missed run catches up. */
const SEND_HOURS = [9, 10, 11]

/**
 * The hourly cron body. Between 9am and noon Eastern, send each device its alerts
 * dated today (or up to two days back, if a run was missed), at most
 * MAX_PER_RUN per device and MAX_SENDS_PER_RUN in all, then mark them sent. A
 * device that fails waits for the next run instead of using up more sends. A 404/410 from the push
 * service means the phone dropped the subscription, so it is forgotten.
 */
export async function sendDueAlerts(store: SubStore, send: Sender, now = Date.now()): Promise<number> {
  const { date, hour } = newYorkNow(now)
  if (!SEND_HOURS.includes(hour)) return 0
  await store.pruneAlerts(addDays(date, -7))
  const due = await store.dueAlerts(addDays(date, -CATCH_UP_DAYS), date)
  const skip = new Set<string>()
  const noted = new Set<string>()
  let tries = 0
  let sent = 0
  const failed = async (a: DueAlert) => {
    skip.add(a.subId)
    await store.markUnsent(a.subId, a.key)
    await store.noteSend(a.subId, false)
  }
  for (const a of due) {
    if (skip.has(a.subId)) continue
    if (tries >= MAX_SENDS_PER_RUN) break
    tries++
    // Claim the alert BEFORE sending: if the write that records it failed after a
    // successful send, the next hourly run would send it a second time. A crash
    // between claim and send costs one missed notification instead.
    await store.markSent(a.subId, a.key)
    let status: number
    try {
      status = await send(a.sub, { title: a.title, body: a.body, url: `./${a.hash}` })
    } catch (err) {
      // One device's failure (bad key, network) must not stop the others; the
      // alert is released and retried on the next hourly run in the window.
      console.error('push send failed', a.subId, err)
      await failed(a)
      continue
    }
    if (status === 404 || status === 410) {
      skip.add(a.subId)
      await store.delete(a.subId)
    } else if (status >= 200 && status < 300) {
      sent++
      if (!noted.has(a.subId)) await store.noteSend(a.subId, true)
      noted.add(a.subId)
    } else {
      await failed(a)
    }
  }
  return sent
}

export async function handle(req: Request, store: SubStore, send: Sender, now = Date.now()): Promise<Response> {
  const url = new URL(req.url)
  const origin = req.headers.get('Origin')
  const m = /^\/sub\/([A-Za-z0-9_-]+?)(\/test|\/alerts)?$/.exec(url.pathname)
  if (!m || !ID.test(m[1])) return new Response('Not found', { status: 404 })
  const [, id, suffix] = m
  const test = suffix === '/test'
  const alerts = suffix === '/alerts'
  const h = cors(origin)
  const reply = (body: string | null, status: number) => new Response(body, { status, headers: h })

  if (req.method === 'OPTIONS') return reply(null, allowedOrigin(origin) ? 204 : 403)

  const isTest = !!test && req.method === 'POST'
  const isAlerts = alerts && req.method === 'PUT'
  const isSub = !suffix && (req.method === 'POST' || req.method === 'DELETE')
  if (!isTest && !isSub && !isAlerts) return reply('Method not allowed', 405)

  // Rate limit before anything else costs a write or a send.
  const ip = callerKey(req)
  const hour = Math.floor(now / 3_600_000)
  if ((await store.hits(ip, hour)) >= WRITES_PER_HOUR) return reply('Too many requests', 429)
  await store.addHit(ip, hour)
  if (Math.random() < 0.01) await store.pruneHits(hour - 24)

  const key = bearer(req)
  if (!key) return reply('Unauthorized', 401)
  const keyHash = await sha256(key)
  const existing = await store.get(id)
  if (existing && existing.keyHash !== keyHash) return reply('Forbidden', 403)

  if (isTest) {
    if (!existing) return reply('Not found', 404)
    const status = await send(existing, TEST_MESSAGE)
    // 404/410: the phone dropped the subscription (app removed, permission off).
    if (status === 404 || status === 410) {
      await store.delete(id)
      return reply('Subscription expired', 410)
    }
    const ok = status >= 200 && status < 300
    if (ok) await store.noteSend(id, true)
    return ok ? reply(null, 204) : reply('Push service refused', 502)
  }

  if (isAlerts) {
    if (!existing) return reply('Not found', 404)
    const raw = await readBody(req)
    if (raw === null) return reply('Too large', 413)
    let parsed: { alerts?: unknown }
    try {
      parsed = JSON.parse(raw) ?? {}
    } catch {
      return reply('Bad JSON', 400)
    }
    const clean = cleanAlerts(parsed.alerts)
    if (!clean) return reply('Not a list of alerts', 400)
    await store.replaceAlerts(id, clean)
    return reply(null, 204)
  }

  if (req.method === 'DELETE') {
    if (existing) await store.delete(id)
    return reply(null, 204)
  }

  const raw = await readBody(req)
  if (raw === null) return reply('Too large', 413)
  let sub: { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } }
  try {
    sub = JSON.parse(raw) ?? {}
  } catch {
    return reply('Bad JSON', 400)
  }
  const { endpoint } = sub
  const p256dh = sub.keys?.p256dh
  const auth = sub.keys?.auth
  if (
    typeof endpoint !== 'string' ||
    endpoint.length > 1000 ||
    !isAllowedEndpoint(endpoint) ||
    typeof p256dh !== 'string' ||
    !B64.test(p256dh) ||
    typeof auth !== 'string' ||
    !B64.test(auth) ||
    !validKeys(p256dh, auth)
  ) {
    return reply('Not a push subscription', 400)
  }
  await store.put(id, { keyHash, endpoint, p256dh, auth, updated: new Date(now).toISOString() })
  return reply(null, 204)
}

function liveSender(env: Env): Sender {
  const vapid: VapidKeys = { publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY, subject: env.VAPID_SUBJECT }
  return (sub, message) => sendPush(sub, message, vapid)
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const visit = await handleVisits(req, visitStore(env.DB), env.VISIT_LIMIT)
    return visit ?? handle(req, d1Store(env.DB), liveSender(env))
  },
  async scheduled(_event: unknown, env: Env): Promise<void> {
    await sendDueAlerts(d1Store(env.DB), liveSender(env))
  },
}

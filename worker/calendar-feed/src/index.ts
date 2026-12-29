// Coast calendar feed: a tiny Cloudflare Worker that stores and serves one
// .ics file per feed so Apple/Google Calendar can SUBSCRIBE and pick up date
// changes by themselves. It holds bytes only: the app builds the .ics on the
// device and PUTs it here; this never sees the database or does any logic.
//
//   GET    /feed/<feedId>.ics   open (calendar apps fetch it; the id is the secret)
//   PUT    /feed/<feedId>       Authorization: Bearer <writeKey>; first PUT claims the id
//   DELETE /feed/<feedId>       same auth ("Stop sharing")
//
// feedId and writeKey are 32 random bytes, base64url (43 chars), made on the
// device. Only sha256(writeKey) is stored.
//
// Storage is D1 (100k row writes/day free; KV allowed only 1k). Writes are open
// by design (anyone may create a feed), so PUT/DELETE are capped per client IP
// per hour with an EXACT counter in D1 (Cloudflare's rate-limit binding is
// approximate and didn't enforce in a live test). The counter is read before
// it is written, so requests over the cap cost no writes.
//
// Downloads use that approximate binding instead: counting each one in D1 would
// cost a write per read. It is a soft guard on database reads: per feed, and per
// caller address for made-up ids. Residual risk: a flood past the free plan's
// 100k requests/day still stops the Worker until reset.

export interface FeedRecord {
  keyHash: string
  ics: string
  updated: string
}

/** Storage seam: D1 in production, an in-memory map in tests. */
export interface FeedStore {
  get(id: string): Promise<FeedRecord | null>
  put(id: string, rec: FeedRecord): Promise<void>
  delete(id: string): Promise<void>
  /** Writes counted for this IP in this hour. */
  hits(ip: string, hour: number): Promise<number>
  /** Count one write for this IP in this hour. */
  addHit(ip: string, hour: number): Promise<void>
  /** Drop counters older than `beforeHour`. */
  pruneHits(beforeHour: number): Promise<void>
}

// Minimal D1 surface, so the Worker needs no @cloudflare/workers-types.
interface D1Statement {
  bind(...values: unknown[]): D1Statement
  first<T>(): Promise<T | null>
  run(): Promise<unknown>
}
export interface D1Like {
  prepare(sql: string): D1Statement
}

/** Cloudflare's rate limit binding (limits are set in wrangler.toml). */
export interface Limiter {
  limit(opts: { key: string }): Promise<{ success: boolean }>
}
export interface ReadLimits {
  /** Per feed: one feed asked for over and over. */
  feed?: Limiter
  /** Per caller address: made-up ids. Roomy, because Google fetches for many people. */
  caller?: Limiter
}

export interface Env {
  DB: D1Like
  FEED_LIMIT?: Limiter
  CALLER_LIMIT?: Limiter
}

const ID = /^[A-Za-z0-9_-]{43}$/
export const MAX_ICS_BYTES = 100_000
/** The app writes at most once per change (5 s debounce); 60/hour is plenty. */
export const WRITES_PER_HOUR = 60

export function d1Store(db: D1Like): FeedStore {
  return {
    async get(id) {
      const row = await db
        .prepare('SELECT key_hash, ics, updated FROM feeds WHERE id = ?')
        .bind(id)
        .first<{ key_hash: string; ics: string; updated: string }>()
      return row ? { keyHash: row.key_hash, ics: row.ics, updated: row.updated } : null
    },
    async put(id, rec) {
      await db
        .prepare(
          'INSERT INTO feeds (id, key_hash, ics, updated) VALUES (?, ?, ?, ?) ' +
            'ON CONFLICT(id) DO UPDATE SET ics = excluded.ics, updated = excluded.updated',
        )
        .bind(id, rec.keyHash, rec.ics, rec.updated)
        .run()
    },
    async delete(id) {
      await db.prepare('DELETE FROM feeds WHERE id = ?').bind(id).run()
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
        'Access-Control-Allow-Methods': 'PUT, DELETE',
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
 * block counts as one caller. Same as callerKey in worker/push.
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

/** Is this key over its limit? A missing or broken limiter never blocks a calendar. */
async function limited(limiter: Limiter | undefined, key: string): Promise<boolean> {
  if (!limiter) return false
  try {
    return !(await limiter.limit({ key })).success
  } catch (err) {
    console.error('rate limiter failed', err)
    return false
  }
}

/**
 * The body as text, or null once it passes MAX_ICS_BYTES. Stops reading there,
 * so a huge request never sits in memory. Same as readBody in worker/push.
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
    if (size > MAX_ICS_BYTES) {
      await reader.cancel()
      return null
    }
    text += decoder.decode(value, { stream: true })
  }
}

export async function handle(
  req: Request,
  store: FeedStore,
  now = Date.now(),
  limits: ReadLimits = {},
): Promise<Response> {
  const url = new URL(req.url)
  const origin = req.headers.get('Origin')
  const m = /^\/feed\/([A-Za-z0-9_-]+?)(\.ics)?$/.exec(url.pathname)
  if (!m || !ID.test(m[1])) return new Response('Not found', { status: 404 })
  const [, id, ics] = m
  const h = cors(origin)
  const reply = (body: string | null, status: number) => new Response(body, { status, headers: h })

  if (req.method === 'OPTIONS') return reply(null, allowedOrigin(origin) ? 204 : 403)

  if (req.method === 'GET' && ics) {
    const caller = callerKey(req)
    if ((await limited(limits.caller, caller)) || (await limited(limits.feed, id))) {
      return new Response('Too many requests', { status: 429, headers: { 'Retry-After': '60' } })
    }
    const rec = await store.get(id)
    if (!rec) return reply('Not found', 404)
    return new Response(rec.ics, {
      headers: {
        'Content-Type': 'text/calendar; charset=utf-8',
        'Cache-Control': 'max-age=300',
        'X-Robots-Tag': 'noindex',
        // Anyone can store a feed, so never let a browser guess it is a web page.
        'X-Content-Type-Options': 'nosniff',
      },
    })
  }

  if (ics || (req.method !== 'PUT' && req.method !== 'DELETE')) return reply('Method not allowed', 405)

  // Rate limit before anything else costs a write.
  const ip = callerKey(req)
  const hour = Math.floor(now / 3_600_000)
  if ((await store.hits(ip, hour)) >= WRITES_PER_HOUR) return reply('Too many requests', 429)
  await store.addHit(ip, hour)
  // Old counters are only bookkeeping; prune them now and then, not every write.
  if (Math.random() < 0.01) await store.pruneHits(hour - 24)

  const writeKey = bearer(req)
  if (!writeKey) return reply('Unauthorized', 401)
  const keyHash = await sha256(writeKey)
  const existing = await store.get(id)
  if (existing && existing.keyHash !== keyHash) return reply('Forbidden', 403)

  if (req.method === 'DELETE') {
    if (existing) await store.delete(id)
    return reply(null, 204)
  }

  const body = await readBody(req)
  if (body === null) return reply('Too large', 413)
  if (!body.startsWith('BEGIN:VCALENDAR')) return reply('Not a calendar', 400)
  await store.put(id, { keyHash, ics: body, updated: new Date(now).toISOString() })
  return reply(null, 204)
}

export default {
  fetch(req: Request, env: Env): Promise<Response> {
    return handle(req, d1Store(env.DB), Date.now(), { feed: env.FEED_LIMIT, caller: env.CALLER_LIMIT })
  },
}

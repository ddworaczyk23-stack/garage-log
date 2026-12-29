import { describe, expect, it } from 'vitest'
import { callerKey, handle, MAX_ICS_BYTES, WRITES_PER_HOUR, type FeedStore, type Limiter } from '../worker/calendar-feed/src/index'
import { sqliteStore } from './feedWorkerDb'

const BASE = 'https://feed.example'
const ID = 'a'.repeat(43)
const KEY = 'k'.repeat(43)
const OTHER = 'z'.repeat(43)
const ICS = 'BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n'

const worker = { fetch: (r: Request, store: FeedStore, now?: number) => handle(r, store, now) }
const env = sqliteStore

function req(method: string, path: string, init: { key?: string; body?: string; origin?: string } = {}) {
  const headers: Record<string, string> = {}
  if (init.key) headers.Authorization = `Bearer ${init.key}`
  if (init.origin) headers.Origin = init.origin
  return new Request(`${BASE}${path}`, { method, headers, body: init.body })
}

describe('calendar feed worker', () => {
  it('stores on PUT and serves the .ics on GET', async () => {
    const e = env()
    expect((await worker.fetch(req('PUT', `/feed/${ID}`, { key: KEY, body: ICS }), e)).status).toBe(204)
    const res = await worker.fetch(req('GET', `/feed/${ID}.ics`), e)
    expect(res.status).toBe(200)
    expect(res.headers.get('Content-Type')).toContain('text/calendar')
    expect(await res.text()).toBe(ICS)
  })

  it('404s an unknown feed and a malformed id', async () => {
    const e = env()
    expect((await worker.fetch(req('GET', `/feed/${ID}.ics`), e)).status).toBe(404)
    expect((await worker.fetch(req('GET', '/feed/short.ics'), e)).status).toBe(404)
    expect((await worker.fetch(req('GET', '/'), e)).status).toBe(404)
  })

  it('only the claiming key can overwrite or delete', async () => {
    const e = env()
    await worker.fetch(req('PUT', `/feed/${ID}`, { key: KEY, body: ICS }), e)
    expect((await worker.fetch(req('PUT', `/feed/${ID}`, { key: OTHER, body: ICS }), e)).status).toBe(403)
    expect((await worker.fetch(req('DELETE', `/feed/${ID}`, { key: OTHER }), e)).status).toBe(403)
    expect((await worker.fetch(req('PUT', `/feed/${ID}`, { body: ICS }), e)).status).toBe(401)
    expect((await worker.fetch(req('DELETE', `/feed/${ID}`, { key: KEY }), e)).status).toBe(204)
    expect((await worker.fetch(req('GET', `/feed/${ID}.ics`), e)).status).toBe(404)
  })

  it('rejects non-calendar and oversized bodies', async () => {
    const e = env()
    expect((await worker.fetch(req('PUT', `/feed/${ID}`, { key: KEY, body: 'hello' }), e)).status).toBe(400)
    const big = 'BEGIN:VCALENDAR' + 'x'.repeat(MAX_ICS_BYTES)
    expect((await worker.fetch(req('PUT', `/feed/${ID}`, { key: KEY, body: big }), e)).status).toBe(413)
  })

  it('allows CORS only from the app origins', async () => {
    const e = env()
    const ok = await worker.fetch(req('OPTIONS', `/feed/${ID}`, { origin: 'https://ddworaczyk23-stack.github.io' }), e)
    expect(ok.status).toBe(204)
    expect(ok.headers.get('Access-Control-Allow-Origin')).toBe('https://ddworaczyk23-stack.github.io')
    const local = await worker.fetch(req('OPTIONS', `/feed/${ID}`, { origin: 'http://localhost:5174' }), e)
    expect(local.status).toBe(204)
    const bad = await worker.fetch(req('OPTIONS', `/feed/${ID}`, { origin: 'https://evil.example' }), e)
    expect(bad.status).toBe(403)
    expect(bad.headers.get('Access-Control-Allow-Origin')).toBeNull()
  })
})

describe('calendar feed worker rate limit', () => {
  it('caps writes per IP per hour, costs no write once capped, and resets next hour', async () => {
    const e = env()
    const now = Date.UTC(2026, 9, 14, 12)
    const put = (t = now) => worker.fetch(req('PUT', `/feed/${ID}`, { key: KEY, body: ICS }), e, t)
    for (let i = 0; i < WRITES_PER_HOUR; i++) expect((await put()).status).toBe(204)
    expect((await put()).status).toBe(429)
    expect(await e.hits('unknown', Math.floor(now / 3_600_000))).toBe(WRITES_PER_HOUR)
    expect((await worker.fetch(req('DELETE', `/feed/${ID}`, { key: KEY }), e, now)).status).toBe(429)
    // The write cap never blocks a calendar app reading the feed.
    expect((await worker.fetch(req('GET', `/feed/${ID}.ics`), e, now)).status).toBe(200)
    expect((await put(now + 3_600_000)).status).toBe(204)
  })

  it('counts each IP separately', async () => {
    const e = env()
    const now = Date.UTC(2026, 9, 14, 12)
    const put = (ip: string) =>
      worker.fetch(
        new Request(`${BASE}/feed/${ID}`, {
          method: 'PUT',
          headers: { Authorization: `Bearer ${KEY}`, 'CF-Connecting-IP': ip },
          body: ICS,
        }),
        e,
        now,
      )
    for (let i = 0; i < WRITES_PER_HOUR; i++) await put('1.1.1.1')
    expect((await put('1.1.1.1')).status).toBe(429)
    expect((await put('2.2.2.2')).status).toBe(204)
  })

  it('counts a whole IPv6 block as one caller, and the next block as another', () => {
    const from = (ip: string) => callerKey(new Request(BASE, { headers: { 'CF-Connecting-IP': ip } }))
    const home = from('2001:db8:1:2:aaaa:bbbb:cccc:dddd')
    for (const ip of ['2001:db8:1:2::1', '2001:0DB8:0001:0002:0:0:0:9']) expect(from(ip)).toBe(home)
    expect(from('2001:db8:1:3::1')).not.toBe(home)
    expect(from('2001:db8::1')).toBe(from('2001:db8:0:0:5::'))
    expect(from('1.1.1.1')).toBe('1.1.1.1')
  })
})

describe('calendar feed worker guards', () => {
  /** Counts per key and refuses past `max`, like Cloudflare's binding. */
  function fakeLimiter(max: number): Limiter {
    const n = new Map<string, number>()
    return {
      async limit({ key }) {
        n.set(key, (n.get(key) ?? 0) + 1)
        return { success: n.get(key)! <= max }
      },
    }
  }
  const get = (id: string, ip: string) =>
    new Request(`${BASE}/feed/${id}.ics`, { headers: { 'CF-Connecting-IP': ip } })

  it('stops reading an upload that is too large', async () => {
    const e = env()
    let pulled = 0
    const body = new ReadableStream<Uint8Array>({
      pull(c) {
        // Would go on for 100 MB if nobody stopped it.
        if (++pulled > 1600) return c.close()
        c.enqueue(new Uint8Array(64 * 1024).fill(32))
      },
    })
    const big = new Request(`${BASE}/feed/${ID}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${KEY}` },
      body,
      duplex: 'half',
    } as RequestInit)
    expect((await handle(big, e)).status).toBe(413)
    expect(pulled).toBeLessThan(10)
    expect(await e.get(ID)).toBeNull()
  })

  it('keeps an accented calendar byte for byte', async () => {
    const e = env()
    const ics = `BEGIN:VCALENDAR\r\n${'é€🚗'.repeat(5000)}\r\nEND:VCALENDAR\r\n`
    expect((await handle(req('PUT', `/feed/${ID}`, { key: KEY, body: ics }), e)).status).toBe(204)
    expect(await (await handle(req('GET', `/feed/${ID}.ics`), e)).text()).toBe(ics)
  })

  it('limits one feed asked for over and over, and leaves other feeds alone', async () => {
    const e = env()
    const other = 'b'.repeat(43)
    for (const id of [ID, other]) await handle(req('PUT', `/feed/${id}`, { key: KEY, body: ICS }), e)
    const limits = { feed: fakeLimiter(2) }
    expect((await handle(get(ID, '1.1.1.1'), e, undefined, limits)).status).toBe(200)
    expect((await handle(get(ID, '2.2.2.2'), e, undefined, limits)).status).toBe(200)
    const over = await handle(get(ID, '3.3.3.3'), e, undefined, limits)
    expect(over.status).toBe(429)
    expect(over.headers.get('Retry-After')).toBe('60')
    expect((await handle(get(other, '1.1.1.1'), e, undefined, limits)).status).toBe(200)
  })

  it('limits a caller who makes up a new id each time, before any lookup', async () => {
    const e = env()
    let lookups = 0
    const store: FeedStore = { ...e, get: (id) => (lookups++, e.get(id)) }
    const limits = { caller: fakeLimiter(2) }
    const ids = ['c', 'd', 'e'].map((c) => c.repeat(43))
    const statuses = []
    for (const id of ids) statuses.push((await handle(get(id, '1.1.1.1'), store, undefined, limits)).status)
    expect(statuses).toEqual([404, 404, 429])
    expect(lookups).toBe(2)
  })

  it('still serves the calendar when the limiter is down', async () => {
    const e = env()
    await handle(req('PUT', `/feed/${ID}`, { key: KEY, body: ICS }), e)
    const down: Limiter = { limit: () => Promise.reject(new Error('down')) }
    expect((await handle(get(ID, '1.1.1.1'), e, undefined, { feed: down, caller: down })).status).toBe(200)
  })
})

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { handleVisits, type Limiter } from '../worker/push/src/visits'
import { countVisit } from '../src/services/visitCount'
import { visits } from './pushWorkerDb'

const SITE = 'https://ddworaczyk23-stack.github.io'
const NOON = Date.parse('2027-01-05T17:00:00Z')
const visit = (query = '', origin = SITE) => new Request(`https://w.example/visit${query}`, { method: 'POST', headers: { Origin: origin } })

describe('visit counter on the server', () => {
  it('keeps only daily totals', async () => {
    const store = visits()
    expect((await handleVisits(visit('?new=1'), store, undefined, NOON))?.status).toBe(204)
    await handleVisits(visit(), store, undefined, NOON)
    await handleVisits(visit(), store, undefined, NOON + 86_400_000)
    expect(await store.recent(30)).toEqual([
      { day: '2027-01-06', opens: 1, fresh: 0 },
      { day: '2027-01-05', opens: 2, fresh: 1 },
    ])
  })

  it('counts nothing from elsewhere or past the limit', async () => {
    const store = visits()
    const full: Limiter = { limit: async () => ({ success: false }) }
    expect((await handleVisits(visit('', 'http://localhost:5173'), store))?.status).toBe(403)
    expect((await handleVisits(visit(), store, full))?.status).toBe(429)
    expect(await store.totals()).toEqual({ opens: 0, fresh: 0 })
  })

  it('shows the totals, and leaves other addresses to notifications', async () => {
    const store = visits()
    await handleVisits(visit('?new=1'), store, undefined, NOON)
    const html = await (await handleVisits(new Request('https://w.example/visits'), store, undefined, NOON))!.text()
    expect(html).toContain('<td>Tue, Jan 5</td><td>1</td><td>1</td>')
    expect(await handleVisits(new Request('https://w.example/sub/x'), store)).toBeNull()
  })
})

describe('visit counter on the device', () => {
  const sent = vi.fn(async (_url: string, _init: RequestInit) => new Response(null, { status: 204 }))
  beforeEach(() => {
    const saved = new Map<string, string>()
    sent.mockClear()
    vi.stubEnv('VITE_PUSH_URL', 'https://w.example/')
    vi.stubGlobal('fetch', sent)
    vi.stubGlobal('location', { origin: SITE })
    vi.stubGlobal('navigator', {})
    vi.stubGlobal('localStorage', { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => saved.set(k, v) })
  })
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it('counts once a day, and is new only once', async () => {
    await countVisit('2027-01-05')
    await countVisit('2027-01-05')
    await countVisit('2027-01-06')
    expect(sent.mock.calls.map(([url]) => url)).toEqual(['https://w.example/visit?new=1', 'https://w.example/visit'])
    expect(sent.mock.calls[0][1].body).toBeUndefined()
  })

  it('tries again after a failure', async () => {
    sent.mockResolvedValueOnce(new Response(null, { status: 404 }))
    await countVisit('2027-01-05')
    await countVisit('2027-01-05')
    expect(sent).toHaveBeenCalledTimes(2)
  })

  it('stays silent for Global Privacy Control, and off the live site', async () => {
    vi.stubGlobal('navigator', { globalPrivacyControl: true })
    await countVisit('2027-01-05')
    vi.stubGlobal('navigator', {})
    vi.stubGlobal('location', { origin: 'http://localhost:5173' })
    await countVisit('2027-01-05')
    expect(sent).not.toHaveBeenCalled()
  })
})

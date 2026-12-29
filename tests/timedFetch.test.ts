import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NETWORK_TIMEOUT_MS, timedFetch, withTimeout } from '../src/services/timedFetch'
import { decodeVin } from '../src/services/vinDecode'

/** A server that never answers: only the abort signal ends the call. */
const silent = (_url: string, init?: RequestInit) =>
  new Promise<Response>((_, reject) => init?.signal?.addEventListener('abort', () => reject(init.signal!.reason)))

describe('network time limit', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('gives up on a request that never answers', async () => {
    vi.stubGlobal('fetch', silent)
    const result = expect(timedFetch('https://x.test')).rejects.toThrow('Timed out')
    await vi.advanceTimersByTimeAsync(NETWORK_TIMEOUT_MS)
    await result
  })

  it('tells the person what to do when a VIN lookup hangs', async () => {
    vi.stubGlobal('fetch', silent)
    const result = decodeVin('1FTEW1EP5LFA00000')
    await vi.advanceTimersByTimeAsync(NETWORK_TIMEOUT_MS)
    expect(await result).toMatchObject({ ok: false, error: expect.stringContaining('try again') })
  })

  it('covers an answer that stops half way through', async () => {
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => ({ ok: true, json: () => silent(url, init) }))
    const result = decodeVin('1FTEW1EP5LFA00000')
    await vi.advanceTimersByTimeAsync(NETWORK_TIMEOUT_MS)
    expect((await result).ok).toBe(false)
  })

  it('limits browser steps, and passes quick answers through', async () => {
    const late = expect(withTimeout(new Promise(() => {}), 'Too slow', 100)).rejects.toThrow('Too slow')
    await vi.advanceTimersByTimeAsync(100)
    await late
    expect(await withTimeout(Promise.resolve(7), 'Too slow', 100)).toBe(7)
  })
})

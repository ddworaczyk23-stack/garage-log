import { describe, expect, it } from 'vitest'
import { syncLine } from '../src/domain/push'

const now = new Date('2026-12-16T12:00:00Z')

describe('syncLine', () => {
  it('says nothing before the first sync', () => {
    expect(syncLine({}, now)).toBeNull()
  })
  it('shows how long ago the last sync was', () => {
    expect(syncLine({ lastSyncAt: '2026-12-16T11:55:00Z' }, now)).toEqual({ text: 'Alerts last synced 5 min ago.', isError: false })
    expect(syncLine({ lastSyncAt: '2026-12-14T12:00:00Z' }, now)?.text).toBe('Alerts last synced 2 days ago.')
  })
  it('shows the last error, and when it last worked', () => {
    const line = syncLine({ lastSyncAt: '2026-12-15T12:00:00Z', lastError: 'Could not reach the server.', lastErrorAt: '2026-12-16T10:00:00Z' }, now)
    expect(line?.isError).toBe(true)
    expect(line?.text).toBe('Alerts did not sync (2 hr ago): Could not reach the server. Last worked 1 day ago.')
  })
})

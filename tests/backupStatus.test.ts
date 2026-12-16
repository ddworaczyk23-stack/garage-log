import { describe, it, expect } from 'vitest'
import { backupStatus, preRestoreFilename } from '../src/domain/backup'

const now = new Date('2026-12-16T12:00:00Z')

describe('backupStatus', () => {
  it('is never when nothing is recorded or the date is junk', () => {
    expect(backupStatus(null, now)).toEqual({ state: 'never', days: null })
    expect(backupStatus(undefined, now).state).toBe('never')
    expect(backupStatus('not a date', now).state).toBe('never')
  })
  it('is fresh under 30 days and stale from 30', () => {
    expect(backupStatus('2026-12-10T12:00:00Z', now)).toEqual({ state: 'fresh', days: 6 })
    expect(backupStatus('2026-11-17T12:00:00Z', now)).toEqual({ state: 'fresh', days: 29 })
    expect(backupStatus('2026-11-16T12:00:00Z', now)).toEqual({ state: 'stale', days: 30 })
  })
  it('never reports negative days for a future timestamp', () => {
    expect(backupStatus('2027-01-01T00:00:00Z', now).days).toBe(0)
  })
})

describe('preRestoreFilename', () => {
  it('is dated and distinct from a normal backup name', () => {
    expect(preRestoreFilename(now)).toBe('garage-log-before-restore-2026-12-16.json')
  })
})

import { describe, expect, it } from 'vitest'
import { notOnSchedule, SERVICE_GROUPS } from '../src/domain/serviceGroups'
import { MAINTENANCE_CATEGORIES, type MaintenanceCategory, type OverrideKind } from '../src/types'

const rule = (category: MaintenanceCategory, kind?: OverrideKind) => ({
  category,
  override: kind ? { kind, note: null, atDate: null, atMiles: null } : null,
})

describe('service groups', () => {
  it('holds every service but Other exactly once', () => {
    const grouped = SERVICE_GROUPS.flatMap((g) => g.categories)
    expect([...grouped].sort()).toEqual(MAINTENANCE_CATEGORIES.filter((c) => c !== 'other').sort())
  })

  it('sets aside parts the schedule does not list, never services that fit every car', () => {
    const aside = notOnSchedule([rule('oil-change'), rule('transmission-fluid'), rule('timing-belt', 'not-needed')])
    expect(aside.has('cvt-fluid')).toBe(true)
    expect(aside.has('timing-belt')).toBe(true)
    expect(aside.has('transmission-fluid')).toBe(false)
    expect(aside.has('tire-replacement')).toBe(false)
  })

  it('sets nothing aside for a car with no schedule', () => {
    expect(notOnSchedule([]).size).toBe(0)
  })
})

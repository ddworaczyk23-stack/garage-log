import { describe, it, expect } from 'vitest'
import { PLAYBOOKS } from '../src/domain/playbooks'
import { REPAIR_PRICES, type RepairPrice } from '../src/domain/repairPrices'

const prices: RepairPrice[] = Object.values(REPAIR_PRICES)

describe('repair prices', () => {
  it('every price is a real range with the page it came from', () => {
    for (const p of prices) {
      expect(p.low, p.label).toBeGreaterThan(0)
      expect(p.high, p.label).toBeGreaterThan(p.low)
      expect(p.page, p.label).toMatch(/^[a-z-]+-cost$/)
    }
    expect(new Set(prices.map((p) => p.page)).size).toBe(prices.length)
  })

  it('every price is used by Check or a scheduled service, and no verdict lists one twice', () => {
    // Used only by the briefs of scheduled services (shopBrief.ts).
    const used = new Set<string>(['tire-rotation', 'engine-air-filter', 'timing-belt', 'differential-fluid', 'battery-test'])
    for (const pb of PLAYBOOKS) for (const o of [...pb.outcomes, pb.fallback]) {
      expect(new Set(o.prices).size, o.id).toBe(o.prices.length)
      o.prices.forEach((id) => used.add(id))
    }
    expect([...used].sort()).toEqual(Object.keys(REPAIR_PRICES).sort())
  })

  it('a verdict that names no repair shows no price', () => {
    for (const id of ['not-sure-generic', 'brake-generic', 'condensation', 'brake-light-parking', 'dead-battery']) {
      const o = PLAYBOOKS.flatMap((p) => [...p.outcomes, p.fallback]).find((x) => x.id === id)!
      expect(o.prices, id).toEqual([])
    }
  })
})

import { describe, it, expect } from 'vitest'
import {
  asksForChecks,
  checkQuote,
  type QuoteInput,
} from '../src/domain/quoteCheck'

function input(over: Partial<QuoteInput> = {}): QuoteInput {
  return { fairLow: 300, fairHigh: 700, quotedTotal: 500, checksDone: null, ...over }
}

describe('checkQuote — rating thresholds', () => {
  it('within the fair range reads as reasonable', () => {
    expect(checkQuote(input({ quotedTotal: 500 })).rating).toBe('reasonable')
    expect(checkQuote(input({ quotedTotal: 700 })).rating).toBe('reasonable') // exactly the top
  })

  it('just above the top (≤1.3×) reads as a bit high', () => {
    expect(checkQuote(input({ quotedTotal: 800 })).rating).toBe('a-bit-high')
    expect(checkQuote(input({ quotedTotal: 910 })).rating).toBe('a-bit-high') // 1.3 × 700
  })

  it('well above the top (>1.3×) reads as worth a second look', () => {
    expect(checkQuote(input({ quotedTotal: 1400 })).rating).toBe('worth-a-second-look')
    expect(checkQuote(input({ quotedTotal: 911 })).rating).toBe('worth-a-second-look')
  })

  it('says "below", not "within", for a quote under the range', () => {
    const r = checkQuote(input({ quotedTotal: 120, rangeName: 'the average range' }))
    expect(r.rating).toBe('reasonable')
    expect(r.reasons[0]).toBe('The quote is below the average range for this job ($300–$700).')
  })

  it('uses fairLow as the anchor top when fairHigh is missing', () => {
    const r = checkQuote(input({ fairLow: 300, fairHigh: null, quotedTotal: 250 }))
    expect(r.rating).toBe('reasonable')
  })
})

describe('checkQuote — a skipped diagnosis step overrides the number', () => {
  it('escalates an otherwise-reasonable quote to worth-a-second-look', () => {
    const r = checkQuote(input({ quotedTotal: 500, checksDone: false }))
    expect(r.rating).toBe('worth-a-second-look')
    expect(r.reasons.join(' ')).toMatch(/checks in your brief/i)
  })

  it('an unanswered question (null) does NOT escalate', () => {
    const r = checkQuote(
      input({ quotedTotal: 500, checksDone: null }),
    )
    expect(r.rating).toBe('reasonable')
  })

  it('checks done (true) does NOT escalate', () => {
    const r = checkQuote(
      input({ quotedTotal: 500, checksDone: true }),
    )
    expect(r.rating).toBe('reasonable')
  })
})

describe('checkQuote — no price anchor (advisory only)', () => {
  it('rates as no-anchor (neutral), not reasonable — the amount was never judged', () => {
    const r = checkQuote({ fairLow: null, fairHigh: null, quotedTotal: 1400, checksDone: null })
    expect(r.rating).toBe('no-anchor')
    expect(r.rating).not.toBe('reasonable')
    expect(r.reasons.join(' ')).toMatch(/no fair-price range/i)
  })

  it('still flags a skipped check without an anchor, overriding the neutral rating', () => {
    const r = checkQuote({
      fairLow: null,
      fairHigh: null,
      quotedTotal: 1400,
      checksDone: false,
    })
    expect(r.rating).toBe('worth-a-second-look')
  })

  it('an anchor of only fairLow still counts as an anchor (not no-anchor)', () => {
    const r = checkQuote({ fairLow: 300, fairHigh: null, quotedTotal: 250, checksDone: null })
    expect(r.rating).toBe('reasonable')
  })
})

describe('checkQuote — robustness + invariants', () => {
  it('always returns a non-empty second-opinion script', () => {
    for (const q of [0, 500, 5000, NaN, -100]) {
      const r = checkQuote(input({ quotedTotal: q }))
      expect(r.secondOpinionScript.length).toBeGreaterThan(0)
    }
  })

  it('always returns at least one reason', () => {
    expect(checkQuote(input()).reasons.length).toBeGreaterThan(0)
  })

  it('a non-positive/NaN quote is treated as "no number yet" (rated on checks only)', () => {
    expect(checkQuote(input({ quotedTotal: NaN })).rating).toBe('reasonable')
    expect(checkQuote(input({ quotedTotal: 0 })).rating).toBe('reasonable')
    // but a skipped check still flags even without a usable number
    const r = checkQuote(input({ quotedTotal: 0, checksDone: false }))
    expect(r.rating).toBe('worth-a-second-look')
  })

  it('never throws on any combination', () => {
    expect(() => checkQuote({ fairLow: null, fairHigh: null, quotedTotal: NaN, checksDone: null })).not.toThrow()
  })
})

describe('asksForChecks', () => {
  it('is true when the brief asks the shop to check something', () => {
    expect(asksForChecks('Please measure pad thickness and check for a seized caliper before quoting pads only.')).toBe(true)
  })

  it('is false when there is nothing to check', () => {
    expect(asksForChecks(null)).toBe(false)
    expect(asksForChecks('   ')).toBe(false)
    expect(asksForChecks('Please no action needed if the light clears.')).toBe(false)
  })
})

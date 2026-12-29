import { describe, expect, it } from 'vitest'
import { playsPitStop } from '../src/motion/opening'
import { secondsAt, STORY_AT_REST, STORY_END, storyAt, wheelState } from '../src/motion/pitStopScene'

describe('when the pit stop plays', () => {
  const open = { on: true, quick: false, route: '/', width: 390, iosBrowser: false }
  it('plays on a fresh open of the home page on a phone', () => {
    expect(playsPitStop(open)).toBe(true)
    expect(playsPitStop({ ...open, route: '' })).toBe(true)
  })
  it('stays out of the way otherwise', () => {
    expect(playsPitStop({ ...open, on: false })).toBe(false)
    expect(playsPitStop({ ...open, quick: true })).toBe(false) // reload, Reduce Motion
    expect(playsPitStop({ ...open, route: '/vehicle/a' })).toBe(false) // a tapped notification
    expect(playsPitStop({ ...open, width: 1280 })).toBe(false)
    expect(playsPitStop({ ...open, iosBrowser: true })).toBe(false) // it plays from the Home Screen
  })
})

describe('the pit stop', () => {
  it('converts between real seconds and story time both ways', () => {
    for (const t of [0, STORY_AT_REST, 5, 7.45, 8.2, 9.27, 10.5, 13, STORY_END]) expect(storyAt(secondsAt(t))).toBeCloseTo(t, 6)
  })
  it('is over in under 12 seconds', () => {
    expect(secondsAt(STORY_END)).toBeLessThan(12)
  })
  it('takes all four wheels off and puts four new ones on', () => {
    for (let wheel = 0; wheel < 4; wheel++) {
      const seen = new Set<string>()
      for (let t = 0; t < STORY_END; t += 0.01) seen.add(wheelState(wheel, t))
      expect([...seen]).toEqual(['worn', 'off', 'new'])
    }
  })
})

import { describe, expect, it } from 'vitest'
import { pageMove } from '../src/motion/route'
import { goesBack } from '../src/motion/swipeBack'
import { closesOnRelease, letGoSpeed, pullsSheet, releaseMs, stretch } from '../src/motion/sheetMotion'

describe('which way a page moves', () => {
  it('comes in from the right going deeper and leaves the same way going back', () => {
    for (const [up, down] of [
      ['/', '/vehicle/a'],
      ['/vehicles', '/vehicle/a'],
      ['/vehicle/a', '/service/a:oil-change'],
      ['/service/a:oil-change', '/brief/a:oil-change'],
      ['/check', '/check/a'],
      ['/settings', '/backup'],
    ]) {
      expect(pageMove(up, down, false)).toBe('push')
      expect(pageMove(down, up, false)).toBe('pop')
    }
  })
  it('melts between tabs, even from deep inside one', () => {
    expect(pageMove('/', '/vehicles', true)).toBe('melt')
    expect(pageMove('/service/a:oil-change', '/', true)).toBe('melt')
    expect(pageMove('/', '/documents', false)).toBe('melt')
  })
  it('opens Check out of its button, but only from outside Check', () => {
    expect(pageMove('/vehicles', '/check', true)).toBe('open')
    expect(pageMove('/', '/check', true)).toBe('open')
    expect(pageMove('/check/a', '/check', true)).toBe('melt')
    expect(pageMove('/check', '/vehicles', true)).toBe('melt')
  })
  it('closes Check back into the button when leaving, not when going on to a brief', () => {
    expect(pageMove('/check', '/vehicles', false, true)).toBe('close')
    expect(pageMove('/check/a', '/vehicle/a', false, true)).toBe('close')
    expect(pageMove('/check/a', '/check', false, true)).toBe('pop')
    expect(pageMove('/check/a', '/brief/1', false)).toBe('push')
    expect(pageMove('/brief/1', '/check/a', false, true)).toBe('pop')
  })
  it('leaves switching cars and same-page taps alone', () => {
    expect(pageMove('/vehicle/a', '/vehicle/b', false)).toBeNull()
    expect(pageMove('/', '/', true)).toBeNull()
  })
})

describe('letting go of a sheet', () => {
  it('closes on a short quick flick or a long slow drag', () => {
    expect(closesOnRelease(30, 600, 0.9)).toBe(true)
    expect(closesOnRelease(220, 600, 0)).toBe(true)
  })
  it('stays on a short slow drag, or when the finger turned back up', () => {
    expect(closesOnRelease(60, 600, 0.1)).toBe(false)
    expect(closesOnRelease(300, 600, -0.5)).toBe(false)
    expect(closesOnRelease(-40, 600, 0.9)).toBe(false)
  })
  it('resists more the further it is pulled past the top', () => {
    expect(stretch(20)).toBeLessThan(20)
    expect(stretch(2000)).toBeLessThan(60)
    expect(stretch(40) - stretch(20)).toBeLessThan(stretch(20))
  })
  it('leaves at the speed of the flick, within reason', () => {
    expect(releaseMs(400, 3)).toBeLessThan(releaseMs(400, 0.6))
    expect(releaseMs(10, 5)).toBe(140)
    expect(releaseMs(600, 0)).toBe(340)
  })
})

describe('how fast the finger let go', () => {
  /** One point every 8 ms. */
  const trail = (...ats: number[]) => ats.map((at, i) => ({ at, t: i * 8 }))
  const speed = (...ats: number[]) => letGoSpeed(trail(...ats), (ats.length - 1) * 8)
  it('reads a steady flick', () => {
    expect(speed(0, 8, 16, 24, 32)).toBe(1)
  })
  it('notices a quick flick back, however far it came', () => {
    expect(speed(0, 20, 40, 60, 80, 100, 92, 84)).toBe(-1)
  })
  it('ignores a wobble as the finger lifts', () => {
    expect(speed(0, 20, 40, 60, 80, 100, 99)).toBeGreaterThan(1)
  })
  it('is nothing after a rest, or for a tap', () => {
    expect(letGoSpeed(trail(0, 40, 80), 200)).toBe(0)
    expect(speed(5)).toBe(0)
  })
})

describe('a touch inside a sheet', () => {
  it('pulls the sheet only down, and only from the top', () => {
    expect(pullsSheet(2, 10, 0)).toBe(true)
    expect(pullsSheet(2, -10, 0)).toBe(false)
    expect(pullsSheet(12, 10, 0)).toBe(false)
    expect(pullsSheet(2, 10, 40)).toBe(false)
  })
})

describe('letting go of a swipe back', () => {
  it('goes back on a flick, or past the middle', () => {
    expect(goesBack(60, 390, 0.8)).toBe(true)
    expect(goesBack(220, 390, 0)).toBe(true)
  })
  it('stays on a short slow drag, or when pushed back', () => {
    expect(goesBack(100, 390, 0)).toBe(false)
    expect(goesBack(300, 390, -0.5)).toBe(false)
    expect(goesBack(4, 390, 2)).toBe(false)
  })
})

import { describe, expect, it } from 'vitest'
import { pageMove } from '../src/motion/route'
import { closesOnRelease, releaseMs, stretch } from '../src/motion/sheetMotion'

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

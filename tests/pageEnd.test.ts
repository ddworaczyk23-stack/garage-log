import { describe, expect, it } from 'vitest'
import { atPageEnd, inLowerHalf } from '../src/components/pageEnd'

const at = (top: number, height = 800, pageHeight = 2000) => ({ top, height, pageHeight })

describe('end of the page', () => {
  it('is reached only when nothing is left below', () => {
    expect(atPageEnd(at(0))).toBe(false)
    expect(atPageEnd(at(1190))).toBe(false)
    expect(atPageEnd(at(1199.5))).toBe(true)
    expect(atPageEnd(at(1260))).toBe(true) // mid-bounce
  })

  it('counts a page that fits the screen as already at its end', () => {
    expect(atPageEnd(at(0, 800, 800))).toBe(true)
  })

  it('leaves room to pan while the keyboard covers part of the page', () => {
    expect(atPageEnd(at(0, 450, 800))).toBe(false)
  })

  it('switches color in the lower half, never on a page that does not scroll', () => {
    expect(inLowerHalf(at(0))).toBe(false)
    expect(inLowerHalf(at(-60))).toBe(false)
    expect(inLowerHalf(at(700))).toBe(true)
    expect(inLowerHalf(at(0, 800, 800))).toBe(false)
  })
})

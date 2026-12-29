import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// Nothing in the app is smaller than 14px (David, 2026-12-29). See DESIGN.md.
const MIN_PX = 14

describe('small text', () => {
  it('has no font size under 14px in app.css', () => {
    const css = readFileSync('src/styles/app.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ''))
    const tooSmall: string[] = []
    for (const m of css.matchAll(/(?<![\w-])font(?:-size)?:\s*([^;{}]+)/g)) {
      // A max(14px, …) floor is how an em size stays safe.
      if (/max\(14px,/.test(m[1])) continue
      const size = m[1].match(/(?:^|[\s(])([\d.]+)(px|rem|em)/)
      if (!size) continue
      const px = Number(size[1]) * (size[2] === 'px' ? 1 : 16)
      if (px < MIN_PX) tooSmall.push(`line ${css.slice(0, m.index).split('\n').length}: ${m[0]}`)
    }
    expect(tooSmall).toEqual([])
  })
})

import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { SCENE_CSS } from '../src/motion/scene'

// The dark theme is one block of tokens in app.css. See DESIGN.md, "After dark".
const css = readFileSync('src/styles/app.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
const tokensIn = (block: string) =>
  Object.fromEntries([...block.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]))

const light = tokensIn(css.match(/:root \{([\s\S]*?)\n\}/)![1])
const dark = {
  ...light,
  ...tokensIn(css.match(/@media screen and \(prefers-color-scheme: dark\) \{\s*:root \{([\s\S]*?)\n {2}\}/)![1]),
}

type Rgba = [number, number, number, number]
function color(theme: Record<string, string>, name: string): Rgba {
  const value = theme[name]
  const alias = value.match(/^var\((--[\w-]+)\)$/)
  if (alias) return color(theme, alias[1])
  const hex = value.match(/^#([0-9a-f]{6})$/i)
  if (hex) return [0, 2, 4].map((i) => parseInt(hex[1].slice(i, i + 2), 16)).concat(1) as Rgba
  return value.match(/[\d.]+/g)!.map(Number) as Rgba
}
const over = (top: Rgba, under: Rgba): Rgba =>
  [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3])).concat(1) as Rgba
function luminance(c: Rgba): number {
  const [r, g, b] = c.slice(0, 3).map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
function contrast(a: Rgba, b: Rgba): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

describe.each([
  ['light', light],
  ['dark', dark],
])('%s theme', (name, theme) => {
  it('has readable text on every surface', () => {
    const weak: string[] = []
    const check = (text: string, on: string, bg: Rgba) => {
      const ratio = contrast(color(theme, text), bg)
      if (ratio < 4.5) weak.push(`${text} on ${on}: ${ratio.toFixed(2)}`)
    }
    for (const text of ['--text', '--text-muted', '--accent'])
      for (const bg of ['--bg', '--bg-card', '--bg-elevated', '--bg-inset']) check(text, bg, color(theme, bg))
    for (const hue of ['--c-overdue', '--c-due', '--c-watch', '--c-ok', '--c-stale', '--c-cost'])
      check(hue, `${hue}-bg on a card`, over(color(theme, `${hue}-bg`), color(theme, '--bg-card')))
    check('--danger', '--danger-tint on a card', over(color(theme, '--danger-tint'), color(theme, '--bg-card')))
    for (const sign of ['--sig-red', '--sig-blue', '--sig-slate']) check('--accent-text', sign, color(theme, sign))
    check('--asphalt', '--sig-amber', color(theme, '--sig-amber'))
    check('--asphalt', '--on-frame', color(theme, '--on-frame'))
    expect(weak).toEqual([])
  })

  it('opens on a hill the color of the page', () => {
    const hills = [...SCENE_CSS.matchAll(/--hill:(#[0-9a-f]{6})/g)].map((m) => m[1])
    expect(hills[name === 'light' ? 0 : 1]).toBe(theme['--bg'])
  })
})

it('tells Chrome that Coast has its own dark theme, so it does not recolor it', () => {
  expect(readFileSync('index.html', 'utf8')).toContain('<meta name="color-scheme" content="light dark" />')
  expect(css).toContain('color-scheme: light dark;')
})

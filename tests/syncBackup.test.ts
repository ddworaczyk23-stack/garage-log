import { expect, it } from 'vitest'
// @ts-expect-error plain JS script, no types
import { KEEP_DAYS, agentPlist, copiesIn, copyName, expired, inspect, isDue } from '../scripts/sync-backup.mjs'

const row = (table: string, data: unknown = {}) => JSON.stringify({ realm: 'me', table, id: '1', data })
const photo = (ref: string, size: number) => row('documents', { blob: { _bt: 'Blob', ref, size } })

it('counts what a whole copy holds', () => {
  const text = [JSON.stringify({ type: 'schema', tables: {} }), row('vehicles'), row('events'), row('events'), photo('1:a', 100), ''].join('\n')
  expect(inspect(text, 120)).toEqual({ cars: 1, visits: 2, documents: 1 })
})

it('refuses a copy that is cut off, stopped early, empty, or missing photos', () => {
  expect(() => inspect(`${row('vehicles')}\n{"realm":"me","ta`, 0)).toThrow('cut off')
  expect(() => inspect(`${row('vehicles')}\n{"type":"error","message":"busy"}`, 0)).toThrow('busy')
  expect(() => inspect(row('events'), 0)).toThrow('no cars')
  expect(() => inspect(`${row('vehicles')}\n${photo('1:a', 100)}\n${photo('1:b', 50)}`, 100)).toThrow('100 of 150')
})

it('makes one copy per calendar month', () => {
  expect(isDue([], '2027-01-02')).toBe(true)
  expect(isDue([copyName('2027-01-02')], '2027-01-31')).toBe(false)
  expect(isDue([copyName('2027-01-31')], '2027-02-01')).toBe(true)
  expect(isDue(['.partial.zip', 'log.txt'], '2027-02-01')).toBe(true)
})

it('removes only old copies, never the newest or a file that is not a copy', () => {
  const old = copyName('2026-01-01')
  expect(expired([old, 'holiday.zip'], '2027-01-02')).toEqual([])
  expect(expired([old, copyName('2026-09-01'), copyName('2027-01-02'), 'holiday.zip'], '2027-01-02')).toEqual([old])
  expect(copiesIn([old, copyName('2027-01-02')])[0]).toBe(copyName('2027-01-02'))
  expect(KEEP_DAYS).toBeLessThanOrEqual(184) // the privacy policy says about six months
})

it('writes a schedule that survives odd characters in a folder name', () => {
  const plist = agentPlist({ node: '/bin/node', script: '/a & b/s.mjs', repo: '/r', log: '/l', path: '/bin' })
  expect(plist).toContain('<string>/a &amp; b/s.mjs</string>')
  expect(plist).toContain('<string>auto</string>')
})

import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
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
  const plist = agentPlist({ node: '/bin/node', script: '/a & b/s.mjs', repo: '/r', log: '/l' })
  expect(plist).toContain('<string>/a &amp; b/s.mjs</string>')
})

it('still starts after an update moves Node to another folder', () => {
  const home = mkdtempSync(join(tmpdir(), 'coast-'))
  const bin = join(home, '.nvm/versions/node/v99.0.0/bin')
  mkdirSync(bin, { recursive: true })
  writeFileSync(join(bin, 'node'), '#!/bin/sh\necho "$@"', { mode: 0o755 })
  const plist: string = agentPlist({ node: '/gone/node', script: '/s.mjs', repo: '/my repo', log: '/l' })
  const plain = (x: string) => x.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&')
  const [cmd, ...args] = [...plist.split('ProgramArguments')[1].split('</array>')[0].matchAll(/<string>([^<]*)<\/string>/g)].map((m) => plain(m[1]))
  expect(execFileSync(cmd, args, { env: { HOME: home, PATH: '/usr/bin:/bin' }, encoding: 'utf8' })).toBe('/s.mjs auto /my repo\n')
})

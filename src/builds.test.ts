import { expect, it } from 'vitest'
// @ts-expect-error plain JS script, no types
import { find } from '../scripts/builds.mjs'

// Newest first. Build 4 is missing: a merge can add more than one commit.
const numbers: Record<string, number> = { aaaaaaa1: 6, bbbbbbb1: 5, '12345678': 3, ddddddd1: 2, eeeeeee1: 1 }
const list = Object.keys(numbers).sort((a, b) => numbers[b] - numbers[a]).map((commit) => ({ commit }))
const lookup = (q: string) => find(list, q, (c: string) => numbers[c])?.commit

it('finds every build by its number, and nothing for a number no build has', () => {
  for (const { commit } of list) expect(lookup(String(numbers[commit]))).toBe(commit)
  for (const q of ['0', '4', '7']) expect(lookup(q)).toBeUndefined()
})

it('finds a build by its old commit-style name, even an all-digit one', () => {
  expect(lookup('bbbbbbb')).toBe('bbbbbbb1')
  expect(lookup('1234567')).toBe('12345678')
  expect(lookup('zzz')).toBeUndefined()
})

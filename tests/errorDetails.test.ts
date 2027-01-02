import { expect, it } from 'vitest'
import { errorDetails } from '../src/domain/errorDetails'

const at = { build: '410', hash: '#/vehicle/veh-3f2504e0-4f89-41d3-9a0c-0305e82c3301', agent: 'Phone', online: true, now: new Date('2027-01-02T14:00:00Z') }

it('says what broke and where, without the ids of cars or entries', () => {
  const error = new TypeError('no row evt-3f2504e0-4f89-41d3-9a0c-0305e82c3301')
  error.stack = 'TypeError: no row\n    at draw (https://x/assets/index.js:1:200)\n    at run (https://x/assets/index.js:1:300)'
  expect(errorDetails(error, at)).toBe(`Coast error details
Build: 410
Screen: /vehicle/…
When: 2027-01-02T14:00:00.000Z
Online: yes
Browser: Phone
Error: TypeError: no row evt-…
  at draw (https://x/assets/index.js:1:200)
  at run (https://x/assets/index.js:1:300)`)
})

it('copes with things that are not errors, no stack, and a plain screen', () => {
  for (const odd of ['text', null, undefined, 7, {}]) expect(errorDetails(odd, { ...at, hash: '' })).toContain('Screen: /\n')
  expect(errorDetails('text', at)).toContain('Error: Error: text')
  expect(errorDetails({ name: 'AbortError', message: 'm' }, at)).toContain('Error: AbortError: m')
})

it('keeps a huge message short', () => {
  expect(errorDetails(new Error('x'.repeat(9000)), at).length).toBeLessThan(3000)
})

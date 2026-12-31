import { describe, expect, it } from 'vitest'
import { mayPull } from '../src/components/pullGuard'

const page = (hasEditor = false) => ({ querySelector: () => (hasEditor ? ({} as Element) : null) }) as Pick<ParentNode, 'querySelector'>

describe('pull to refresh guard', () => {
  it('allows a pull on ordinary pages', () => {
    for (const r of ['/', '/vehicles', '/vehicle/veh-1', '/check', '/settings', '/documents']) {
      expect(mayPull(r, page(), [])).toBe(true)
    }
  })

  it('never pulls on pages that are one long unsaved form', () => {
    for (const r of ['/add-vehicle', '/import/veh-1', '/catch-up/veh-1', '/check/veh-1']) expect(mayPull(r, page(), [])).toBe(false)
  })

  it('never pulls while a popup or an editor is open', () => {
    expect(mayPull('/vehicle/veh-1', page(true), [])).toBe(false)
  })

  it('never pulls while a field that was typed in is still on the page', () => {
    expect(mayPull('/brief/x', page(), [{ isConnected: true }])).toBe(false)
    expect(mayPull('/brief/x', page(), [{ isConnected: false }])).toBe(true)
  })
})

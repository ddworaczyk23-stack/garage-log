import { describe, expect, it } from 'vitest'
import { alertText, isEmail, offerSignIn, problemIn } from '../src/domain/signIn'
import { HOLD_MS, holdLeft, landOn, pageReady } from '../src/motion/splash'
import { SPLASH_BODY, SPLASH_HEAD } from '../src/motion/scene'

describe('sign-in words', () => {
  it('fills in the address and says problems plainly', () => {
    expect(alertText({ type: 'info', message: 'Sent to {email}', messageParams: { email: 'a@b.co' } })).toBe('Sent to a@b.co')
    expect(alertText({ type: 'error', messageCode: 'INVALID_OTP', message: 'Unauthorized' })).toMatch(/^That code didn’t work/)
    expect(alertText({ type: 'error', message: "Could not connect to server. Please verify that your origin 'x'" })).toMatch(/^Couldn’t reach/)
  })
  it('counts what signing out would lose', () => {
    const ask = (n: string) => alertText({ type: 'warning', messageCode: 'LOGOUT_CONFIRMATION', message: '', messageParams: { numUnsyncedChanges: n } })
    expect(ask('1')).toBe('1 change hasn’t synced yet. Signing out now loses it.')
    expect(ask('3')).toBe('3 changes haven’t synced yet. Signing out now loses them.')
  })
  it('does not report "code sent" as a problem', () => {
    const sent = { type: 'info', messageCode: 'OTP_SENT', message: 'sent' }
    expect(problemIn([sent])).toBeNull()
    expect(problemIn([sent, { type: 'error', message: 'Blocked' }])).toBe('Blocked')
  })
  it('checks an address', () => {
    expect(isEmail('a.b+c@mail.example.com')).toBe(true)
    for (const t of ['', 'a@b', 'a b@c.com', 'a@b.com as c@d.com']) expect(isEmail(t)).toBe(false)
  })
})

describe('offering sign-in on its own', () => {
  const fresh = { route: '/', cars: 0, seen: false, signedIn: false, iosBrowser: false }
  it('happens once, on an empty app', () => {
    expect(offerSignIn(fresh)).toBe(true)
  })
  it('never covers someone’s cars, a link they opened, or the Home Screen guide', () => {
    for (const change of [{ cars: 1 }, { seen: true }, { signedIn: true }, { iosBrowser: true }, { route: '/settings' }]) {
      expect(offerSignIn({ ...fresh, ...change })).toBe(false)
    }
  })
})

describe('loading screen', () => {
  const page = (...found: string[]) => ({ querySelector: (q: string) => (found.includes(q) ? {} : null) }) as unknown as ParentNode
  it('leaves once a page is up and not still grey placeholders', () => {
    expect(pageReady(page())).toBe(false)
    expect(pageReady(page('.page, .sign-in', '.app-main .skel'))).toBe(false)
    expect(pageReady(page('.page, .sign-in'))).toBe(true)
  })
  it('plays its entrance in full, unless it was skipped or this is a reload', () => {
    expect(holdLeft(200, false)).toBe(HOLD_MS - 200)
    expect(holdLeft(HOLD_MS + 500, false)).toBe(0)
    expect(holdLeft(200, true)).toBe(0)
  })
  it('puts one box exactly over another', () => {
    expect(landOn({ left: 100, top: 200, width: 132 }, { left: 148, top: 13, width: 33 })).toBe('translate(48px, -187px) scale(0.25)')
  })
  it('needs nothing from the network', () => {
    expect(SPLASH_HEAD + SPLASH_BODY).not.toMatch(/url\(|src=|href=|__WORD__/)
  })
})

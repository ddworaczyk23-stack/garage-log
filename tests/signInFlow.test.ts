import { beforeEach, describe, expect, it, vi } from 'vitest'

// A stand-in for the sync add-on: it asks through userInteraction and, like the
// real one, can still ask after the person has given up on that try.
const cloud = vi.hoisted(() => {
  const subject = () => {
    let tell: (v: unknown) => void = () => {}
    return { subscribe: (f: (v: unknown) => void) => { tell = f }, next: (v: unknown) => tell(v), value: { isLoggedIn: false } }
  }
  return { userInteraction: subject(), currentUser: subject(), login: vi.fn(() => new Promise(() => {})) }
})
vi.mock('../src/db/cloud', () => ({ cloudConfigured: true }))
vi.mock('../src/db/push', () => ({ inIosBrowser: () => false }))
vi.mock('../src/db/db', () => ({ db: { cloud, appMeta: { put: async () => {} } } }))

import { changeEmail, closeSignIn, openSignIn, sendCode, signInState, startSignIn } from '../src/db/signIn'

const ask = (type: string, email = 'a@example.com') => {
  const q = {
    type,
    title: 'T',
    alerts: [{ type: 'info', messageCode: 'OTP_SENT', message: 'sent', messageParams: { email } }],
    onSubmit: vi.fn(() => cloud.userInteraction.next(undefined)),
    onCancel: vi.fn(() => cloud.userInteraction.next(undefined)),
  }
  cloud.userInteraction.next(q)
  return q
}

startSignIn()

describe('questions from a sign-in someone gave up on', () => {
  beforeEach(() => {
    closeSignIn()
    openSignIn()
    sendCode('a@example.com')
  })

  it('moves on to the code while they are still waiting', () => {
    expect(ask('otp').onCancel).not.toHaveBeenCalled()
    expect(signInState()).toMatchObject({ open: true, step: 'code', busy: false })
  })

  it('stays closed when the code question arrives after closing', () => {
    closeSignIn()
    expect(ask('otp').onCancel).toHaveBeenCalled()
    expect(signInState()).toMatchObject({ open: false, notice: null })
  })

  it('stays closed when that try fails after closing', () => {
    closeSignIn()
    expect(ask('message-alert').onSubmit).toHaveBeenCalled()
    expect(signInState()).toMatchObject({ open: false, notice: null })
  })

  it('ignores the old address after choosing a different one', () => {
    ask('otp')
    changeEmail()
    expect(ask('otp').onCancel).toHaveBeenCalled()
    expect(signInState().step).toBe('email')
    sendCode('b@example.com')
    expect(ask('otp', 'a@example.com').onCancel).toHaveBeenCalled()
    ask('otp', 'b@example.com')
    expect(signInState().step).toBe('code')
  })

  it('still shows the question about signing out with unsynced changes', () => {
    closeSignIn()
    const q = ask('logout-confirmation')
    expect(q.onCancel).not.toHaveBeenCalled()
    expect(signInState().notice).toBe(q)
  })
})

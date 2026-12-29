import { useEffect, useState } from 'preact/hooks'
import type { DXCUserInteraction } from 'dexie-cloud-addon'
import { db } from './db'
import { cloudConfigured } from './cloud'
import { inIosBrowser } from './push'
import { offerSignIn, problemIn } from '../domain/signIn'
import { NETWORK_TIMEOUT_MS } from '../services/timedFetch'

// Drives Coast's own sign-in screen (components/SignIn.tsx) in place of the
// Dexie Cloud pop-up. The addon asks its questions through
// db.cloud.userInteraction and waits for an answer to each, so every question
// must be answered here or shown: an ignored one leaves login() hanging.

const SEEN_KEY = 'signInSeen'

export interface SignInState {
  open: boolean
  step: 'email' | 'code'
  email: string
  busy: boolean
  problem: string | null
  /** A question that isn't part of signing in, such as unsynced changes on sign out. */
  notice: DXCUserInteraction | null
}

const closed: SignInState = { open: false, step: 'email', email: '', busy: false, problem: null, notice: null }
let state = closed
const watchers = new Set<(s: SignInState) => void>()
function set(change: Partial<SignInState>): void {
  state = { ...state, ...change }
  for (const tell of watchers) tell(state)
}

let question: DXCUserInteraction | undefined
/** Which try is the current one. An older one that ends late is ignored. */
let attempt = 0
/** Someone is waiting for a code. A request can't be called back once it is
 *  sent, so its question may still arrive after they closed or went back. */
let waiting = false
/** Tries whose request has not finished, given up on or not. */
let running = 0
let slow: ReturnType<typeof setTimeout> | undefined

function working(): void {
  clearTimeout(slow)
  set({ busy: true, problem: null })
  slow = setTimeout(() => set({ busy: false, problem: 'This is taking too long. Check your connection and try again.' }), NETWORK_TIMEOUT_MS)
}
function stopped(change: Partial<SignInState>): void {
  clearTimeout(slow)
  set({ busy: false, ...change })
}

/** Drop the question on screen, which also ends the try that asked it. */
function dropQuestion(): void {
  attempt++
  waiting = false
  const old = question
  question = undefined
  old?.onCancel?.()
}

export function startSignIn(): void {
  if (!cloudConfigured) return
  db.cloud.userInteraction.subscribe((q) => {
    question = q
    if (!q) return set({ notice: null })
    if (q.type === 'otp') {
      const sentTo = q.alerts.find((a) => a.messageCode === 'OTP_SENT')?.messageParams?.email ?? state.email
      if (!state.open || !waiting || sentTo !== state.email) return q.onCancel()
      return stopped({ step: 'code', problem: problemIn(q.alerts) })
    }
    if (q.type === 'email') return stopped({ open: true, step: 'email', problem: problemIn(q.alerts) })
    if (q.type === 'message-alert' && (state.open || running > 0)) {
      if (waiting) stopped({ problem: problemIn(q.alerts) ?? q.title })
      return q.onSubmit({})
    }
    clearTimeout(slow)
    set({ busy: false, notice: q })
  })
  db.cloud.currentUser.subscribe((user) => {
    if (user.isLoggedIn && state.open) closeSignIn()
  })
}

/** On a brand-new Coast, offer sign-in once. Call before the first render. */
export async function offerSignInOnce(route: string): Promise<void> {
  if (!cloudConfigured) return
  const cars = await db.vehicles.count()
  if (cars > 0) return
  const seen = !!(await db.appMeta.get(SEEN_KEY))
  const signedIn = !!db.cloud.currentUser.value.isLoggedIn
  if (offerSignIn({ route, cars, seen, signedIn, iosBrowser: inIosBrowser() })) openSignIn()
}

export function openSignIn(): void {
  set({ ...closed, open: true })
}

export function closeSignIn(): void {
  clearTimeout(slow)
  set(closed)
  dropQuestion()
  void db.appMeta.put({ key: SEEN_KEY, value: true }).catch(() => {})
}

export function sendCode(email: string): void {
  set({ email })
  working()
  if (question?.type === 'email') {
    waiting = true
    return question.onSubmit({ email })
  }
  dropQuestion()
  waiting = true
  running++
  const mine = attempt
  db.cloud.login({ email, grant_type: 'otp' }).finally(() => running--).catch((err: unknown) => {
    if (mine !== attempt || !state.open) return
    console.error('[sign-in]', err)
    stopped({ problem: state.problem ?? 'Couldn’t sign in. Check your connection and try again.' })
  })
}

export function submitCode(otp: string): void {
  if (question?.type !== 'otp') return set({ problem: 'That code has run out. Send a new one.' })
  working()
  question.onSubmit({ otp })
}

export function changeEmail(): void {
  dropQuestion()
  stopped({ step: 'email', problem: null })
}

export const signInState = (): SignInState => state

export function useSignIn(): SignInState {
  const [now, setNow] = useState(state)
  useEffect(() => {
    watchers.add(setNow)
    setNow(state) // it may have changed since the first render
    return () => void watchers.delete(setNow)
  }, [])
  return now
}

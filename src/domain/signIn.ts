// What the sign-in screen says and shows for each question Dexie Cloud asks.
// Pure: the addon's own types stay out so this can be tested on its own.

export interface SignInAlert {
  type: string
  messageCode?: string
  message: string
  messageParams?: Record<string, unknown>
}

/** Same shape the sync service accepts. */
export function isEmail(text: string): boolean {
  return /^[\w-+.]+@([\w-]+\.)+[\w-]{2,10}$/.test(text)
}

export function alertText(a: SignInAlert): string {
  const text = a.message.replace(/\{(\w+)\}/g, (all, key) => String(a.messageParams?.[key] ?? all))
  if (a.messageCode === 'INVALID_OTP') return 'That code didn’t work. Check it, or send a new one.'
  if (a.messageCode === 'LOGOUT_CONFIRMATION') {
    const n = Number(a.messageParams?.numUnsyncedChanges)
    return `${n === 1 ? '1 change hasn’t' : `${n || 'Some'} changes haven’t`} synced yet. Signing out now loses ${n === 1 ? 'it' : 'them'}.`
  }
  if (/offline/i.test(text)) return 'You’re offline. Connect to the internet and try again.'
  if (/could not connect/i.test(text)) return 'Couldn’t reach the sync service. Check your connection and try again.'
  return text
}

/** The first thing that went wrong, if anything did. */
export function problemIn(alerts: SignInAlert[]): string | null {
  const bad = alerts.find((a) => a.type !== 'info')
  return bad ? alertText(bad) : null
}

/** Offer sign-in once there is a car worth keeping, until it is answered.
 *  Before that, nobody knows yet what they would be signing in to. */
export function offerSignIn(s: {
  cars: number
  seen: boolean
  signedIn: boolean
  /** Safari on an iPhone keeps its own list; Coast belongs on the Home Screen there. */
  iosBrowser: boolean
}): boolean {
  return s.cars > 0 && !s.seen && !s.signedIn && !s.iosBrowser
}

/**
 * Did a whole sign-in code just land in the box, filled in by the phone or
 * pasted? Typed by hand it never counts: the code's length is the sync
 * service's business, so only the person knows when they are done.
 * `how` is the input event's inputType, which some phones leave empty.
 */
export function codeArrived(before: string, now: string, how = ''): boolean {
  const code = now.trim()
  // One unbroken word. Half the email pasted along with it is not a code.
  if (now === before || !/^[\w-]{4,64}$/.test(code)) return false
  if (how.startsWith('delete') || how.startsWith('history')) return false
  if (how === 'insertText' || how === 'insertCompositionText') return now.length - before.length >= 4
  return true
}

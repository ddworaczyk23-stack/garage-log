import { useEffect, useRef, useState } from 'preact/hooks'
import { changeEmail, closeSignIn, sendCode, submitCode, useSignIn, type SignInState } from '../db/signIn'
import { alertText, codeArrived, isEmail } from '../domain/signIn'
import { SCENE } from '../motion/scene'
import { useLeave } from '../motion/leave'
import { Sheet, useBackCloses } from './ui'

/** The sign-in screen, and any other question the sync service asks. */
export function SignIn() {
  const now = useSignIn()
  return (
    <>
      {now.open && <SignInScreen now={now} />}
      {now.notice && <Notice question={now.notice} />}
    </>
  )
}

/**
 * Full screen, same drawing as the loading screen. Signing in is always optional: the last button is the way past it.
 */
function SignInScreen({ now }: { now: SignInState }) {
  const ref = useRef<HTMLDivElement>(null)
  const title = useRef<HTMLHeadingElement>(null)
  const field = useRef<HTMLInputElement>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const typed = useRef('')
  const code = now.step === 'code'
  useLeave(ref, 'is-leaving')
  useBackCloses(closeSignIn)

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    const shell = document.querySelector<HTMLElement>('.app-shell')
    if (shell) shell.inert = true
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeSignIn()
    window.addEventListener('keydown', onKey)
    return () => {
      if (shell) shell.inert = false
      window.removeEventListener('keydown', onKey)
      before?.focus?.({ preventScroll: true })
    }
  }, [])

  // The heading first, not the field: a phone's keyboard would cover the screen.
  useEffect(() => {
    setProblem(null)
    typed.current = ''
    if (code) field.current?.focus()
    else title.current?.focus({ preventScroll: true })
  }, [code])

  // The phone filled the code in, or it was pasted: nothing left to do but sign in.
  function onInput(e: InputEvent) {
    const text = field.current!.value
    const whole = code && codeArrived(typed.current, text, e.inputType)
    typed.current = text
    if (!whole || now.busy) return
    setProblem(null)
    submitCode(text.trim())
  }

  function submit(e: Event) {
    e.preventDefault()
    const text = field.current!.value.trim()
    const wrong = code ? (text ? null : 'Enter the code from the email.') : isEmail(text) ? null : 'Enter a full email address, like you@example.com.'
    setProblem(wrong)
    if (wrong) return field.current!.focus()
    if (code) submitCode(text)
    else sendCode(text)
  }

  const shown = problem ?? now.problem
  return (
    <div class="sign-in is-entering" role="dialog" aria-modal="true" aria-labelledby="si-title" ref={ref}>
      <div class="sc is-entering" aria-hidden="true" dangerouslySetInnerHTML={{ __html: SCENE }} />
      <form class="si-form" key={now.step} onSubmit={submit} noValidate>
        <h2 id="si-title" tabIndex={-1} ref={title}>{code ? 'Check your email' : 'Sign in'}</h2>
        <p class="si-lead">
          {code
            ? <>We sent a code to <b>{now.email}</b>. Enter it here to finish.</>
            : 'Your cars and history, the same on every device. We email you a code, so there is no password.'}
        </p>
        <label for="si-field">{code ? 'Code' : 'Email'}</label>
        <input
          id="si-field"
          ref={field}
          type={code ? 'text' : 'email'}
          inputMode={code ? 'text' : 'email'}
          autoComplete={code ? 'one-time-code' : 'email'}
          autoCapitalize="none"
          autoCorrect="off"
          spellcheck={false}
          placeholder={code ? 'Code from the email' : 'you@example.com'}
          defaultValue={code ? '' : now.email}
          onInput={onInput}
          aria-invalid={shown ? true : undefined}
          aria-describedby="si-problem"
        />
        <p id="si-problem" class="si-problem" role="alert">{shown}</p>
        <button type="submit" class="btn si-go" disabled={now.busy}>
          {code ? (now.busy ? 'Signing in…' : 'Sign in') : now.busy ? 'Sending…' : 'Email me a code'}
        </button>
        {code ? (
          <div class="si-more">
            <button type="button" class="si-link" disabled={now.busy} onClick={() => { changeEmail(); sendCode(now.email) }}>Send a new code</button>
            <button type="button" class="si-link" onClick={changeEmail}>Use a different email</button>
          </div>
        ) : (
          <>
            <button type="button" class="si-link" onClick={closeSignIn}>Use Coast without an account</button>
            {/* A new tab, so what was typed here stays. */}
            <nav class="legal-links" aria-label="Privacy and terms">
              <a href="#/privacy" target="_blank" rel="noopener">Privacy policy</a>
              <a href="#/terms" target="_blank" rel="noopener">Terms</a>
            </nav>
          </>
        )}
      </form>
    </div>
  )
}

/** Rare: signing out with changes that haven't synced, or a message from the service. */
function Notice({ question: q }: { question: NonNullable<SignInState['notice']> }) {
  const signOut = q.type === 'logout-confirmation'
  const cancel = () => (q.cancelLabel ? q.onCancel() : q.onSubmit({}))
  return (
    <Sheet title={signOut ? 'Sign out?' : q.title} onClose={cancel}>
      {q.alerts.map((a) => <p key={a.message}>{alertText(a)}</p>)}
      <div class="si-notice">
        {'options' in q && q.options?.map((o) => (
          <button key={o.value} type="button" class="btn" onClick={() => q.onSubmit({ [o.name]: o.value })}>{o.displayName}</button>
        ))}
        {signOut && <button type="button" class="btn" onClick={cancel}>Stay signed in</button>}
        {q.submitLabel && (
          <button type="button" class={`btn${signOut ? ' btn-danger' : ''}`} onClick={() => q.onSubmit({})}>
            {signOut ? 'Sign out anyway' : q.submitLabel}
          </button>
        )}
      </div>
    </Sheet>
  )
}

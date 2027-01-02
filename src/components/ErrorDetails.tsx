import { useState } from 'preact/hooks'
import { CONTACT } from '../domain/contact'
import { errorDetails } from '../domain/errorDetails'

declare const __COAST_BUILD__: string

export const WarningIcon = () => (
  <span class="empty-icon" aria-hidden="true">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4 2.8 20h18.4zM12 10v4.5M12 17.3v.1" /></svg>
  </span>
)

/** Copies what broke, for the person to send. Nothing is sent from here, and
 *  they can read it first. */
export function ErrorDetails({ error }: { error: unknown }) {
  const [text] = useState(() => errorDetails(error, {
    build: __COAST_BUILD__,
    hash: location.hash,
    agent: navigator.userAgent,
    online: navigator.onLine,
    now: new Date(),
  }))
  const [copied, setCopied] = useState<'yes' | 'failed' | null>(null)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied('yes')
    } catch {
      setCopied('failed')
    }
  }
  return (
    <div class="error-details">
      <button class="btn btn-secondary" type="button" onClick={copy}>Copy error details</button>
      <p class="muted small" role="status">
        {copied === 'yes' && <>Copied. Paste it in an email to <a href={`mailto:${CONTACT}`}>{CONTACT}</a>.</>}
        {copied === 'failed' && <>Couldn't copy. Select the text below and send it to <a href={`mailto:${CONTACT}`}>{CONTACT}</a>.</>}
      </p>
      <details class="small" open={copied === 'failed'}>
        <summary>See what it says</summary>
        <pre>{text}</pre>
      </details>
    </div>
  )
}

/** The whole page when the database won't open, so nothing else can show. */
export function StartFailed({ error }: { error: unknown }) {
  return (
    <div class="empty-state">
      <WarningIcon />
      <p class="empty-title">Coast couldn't start</p>
      <p class="muted small">
        This browser's local storage may be unavailable (private browsing mode, or storage is full). Try a normal
        browsing window, or reload.
      </p>
      <ErrorDetails error={error} />
    </div>
  )
}

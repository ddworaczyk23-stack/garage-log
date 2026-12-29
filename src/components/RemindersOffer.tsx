import { useState } from 'preact/hooks'
import { declineReminders, enablePush } from '../db/push'

export type RemindersStage = 'idle' | 'busy' | 'on'

/** Home, once a service is logged: the first moment there is a date to be
 *  reminded of. Offered until it is answered; Settings keeps the switches. */
export function RemindersOffer({ busy, setStage }: { busy: boolean; setStage: (stage: RemindersStage) => void }) {
  const [problem, setProblem] = useState('')

  // Straight from the tap: iPhones refuse to ask for permission otherwise.
  async function turnOn() {
    setStage('busy')
    setProblem('')
    try {
      await enablePush()
      setStage('on')
    } catch (err) {
      setProblem(err instanceof Error ? err.message : 'Something went wrong. Please try again.')
      setStage('idle')
    }
  }

  return (
    <section class="card box" aria-labelledby="reminders-offer-title">
      <div class="box-head"><h3 id="reminders-offer-title">Get a reminder when it’s due</h3></div>
      <div class="box-body">
        <p class="muted small">Coast can send this device a notification when a service comes due, or when it’s time to confirm your mileage.</p>
        {problem && <p class="notice notice-error" role="alert">{problem}</p>}
        <div class="fr-actions">
          <button type="button" class="btn" disabled={busy} onClick={turnOn}>{busy ? 'Turning on…' : 'Turn on reminders'}</button>
          <button type="button" class="btn-link" disabled={busy} onClick={declineReminders}>Not now</button>
        </div>
      </div>
    </section>
  )
}

export function RemindersOn() {
  return (
    <p class="notice notice-success" role="status">
      Reminders are on. Choose which ones in <a href="#/settings">Settings</a>.
    </p>
  )
}

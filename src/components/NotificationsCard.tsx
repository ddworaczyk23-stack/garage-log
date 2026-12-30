import { useState } from 'preact/hooks'
import { alertPrefs, disablePush, currentPushSupport, enablePush, getPushState, getPushSyncStatus, sendTestPush, setAlertPref } from '../db/push'
import { syncLine, type AlertPrefs } from '../domain/push'
import { useQuery } from '../db/useQuery'
import { ConfirmButton } from './ui'
import { InstallGuide } from './InstallGuide'

const ALERT_SWITCHES: [keyof AlertPrefs, string][] = [
  ['due', 'Service due dates'],
  ['safety', 'Safety items only (brakes, tires, timing belt)'],
  ['mileage', 'Confirm your mileage'],
  ['backup', 'Back up reminder (monthly)'],
  ['summary', 'Monthly summary (the 1st)'],
]

/** Settings card: turn on notifications for this phone and send a test.
 * Rendered only when the build has the push Worker configured. */
export function NotificationsCard() {
  const state = useQuery(async () => (await getPushState()) ?? null)
  const syncStatus = useQuery(getPushSyncStatus)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const support = currentPushSupport()
  if (state === undefined) return null // still reading local state

  const run = async (work: () => Promise<string>) => {
    setBusy(true)
    setStatus('')
    try {
      setStatus(await work())
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Something went wrong. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div class="card box settings-notifications">
      <div class="box-head"><h3>Notifications</h3></div>
      <div class="box-body">
        {support === 'unsupported' && (
          <p class="muted small">This browser can't receive notifications.</p>
        )}
        {support === 'needs-install' && (
          <>
            <p class="muted small">
              On iPhone, notifications work once Coast is on your Home Screen. <strong>It starts empty there:</strong>{' '}
              <a href="#/backup">save a backup</a> here first, then restore it in the Home Screen app.
            </p>
            <InstallGuide />
          </>
        )}
        {support === 'ready' && !state && (
          <>
            <p class="muted small">Get a nudge on this phone when something needs attention.</p>
            <button
              type="button"
              class="btn btn-wide"
              disabled={busy}
              onClick={() => run(async () => { await enablePush(); return 'Notifications are on. Send a test to check.' })}
            >
              {busy ? 'Turning on…' : 'Turn on notifications'}
            </button>
          </>
        )}
        {support === 'ready' && state && (
          <>
            <p class="muted small">On for this phone. Sent at 9am Eastern.</p>
            {(() => {
              const line = syncLine(syncStatus ?? {}, new Date())
              return line && (
                <p class={`small ${line.isError ? 'notice notice-error' : 'muted'}`} role={line.isError ? 'alert' : undefined}>
                  {line.text}
                </p>
              )
            })()}
            {ALERT_SWITCHES.map(([kind, label]) => {
              const on = alertPrefs(state)[kind]
              return (
                <div key={kind} class="switch-row">
                  <span>{label}</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={on}
                    aria-label={label}
                    class="schedule-switch"
                    disabled={busy}
                    onClick={() => run(async () => { await setAlertPref(kind, !on); return '' })}
                  >
                    <i />
                  </button>
                </div>
              )
            })}
            <button
              type="button"
              class="btn btn-secondary btn-wide"
              disabled={busy}
              onClick={() => run(async () => { await sendTestPush(); return 'Sent. It should arrive in a few seconds.' })}
            >
              {busy ? 'Sending…' : 'Send a test notification'}
            </button>
            <p class="muted small">
              <ConfirmButton
                label="Turn off"
                confirmLabel="Turn off"
                busyLabel="Turning off…"
                onConfirm={async () => {
                  await disablePush()
                  setStatus('')
                }}
              />
            </p>
          </>
        )}
        {status && (
          <p class="muted small" role="status">
            {status}
          </p>
        )}
      </div>
    </div>
  )
}

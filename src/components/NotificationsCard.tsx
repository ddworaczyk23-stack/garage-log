import { useState } from 'preact/hooks'
import { alertPrefs, disablePush, currentPushSupport, enablePush, getPushState, getPushSyncStatus, sendTestPush, setAlertPref } from '../db/push'
import { syncLine, type AlertPrefs } from '../domain/push'
import { useQuery } from '../db/useQuery'
import { STALE_ODOMETER_DAYS } from '../domain/reminderEngine'
import { ConfirmButton, SwitchRow } from './ui'
import { InstallGuide } from './InstallGuide'

const ALERT_SWITCHES: [keyof AlertPrefs, string, string][] = [
  ['due', 'Service due dates', 'When any service comes due'],
  ['safety', 'Safety items only', 'Brakes, tires and timing belt'],
  ['mileage', 'Confirm your mileage', `When your last reading is over ${STALE_ODOMETER_DAYS} days old`],
  ['backup', 'Back up reminder', 'A month after your last backup'],
  ['summary', 'Monthly summary', 'What is coming up, on the 1st'],
]

/** Settings card: turn on notifications for this phone and send a test.
 * Rendered only when the build has the push Worker configured. */
export function NotificationsCard() {
  const state = useQuery(async () => (await getPushState()) ?? null)
  const syncStatus = useQuery(getPushSyncStatus)
  const [busy, setBusy] = useState<'' | 'on' | 'switch' | 'test'>('')
  const [status, setStatus] = useState('')
  const support = currentPushSupport()
  if (state === undefined) return null // still reading local state

  const prefs = alertPrefs(state)
  const synced = syncLine(syncStatus ?? {}, new Date())

  const run = async (what: 'on' | 'switch' | 'test', work: () => Promise<string>) => {
    setBusy(what)
    setStatus('')
    try {
      setStatus(await work())
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Something went wrong. Please try again.')
    } finally {
      setBusy('')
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
              disabled={!!busy}
              onClick={() => run('on', async () => { await enablePush(); return 'Notifications are on. Send a test to check.' })}
            >
              {busy === 'on' ? 'Turning on…' : 'Turn on notifications'}
            </button>
          </>
        )}
        {support === 'ready' && state && (
          <>
            <dl class="sd-facts">
              <div>
                <dt>This phone</dt>
                <dd>On, sent at 9am Eastern</dd>
              </div>
              {synced && !synced.isError && (
                <div>
                  <dt>Last synced</dt>
                  <dd>{synced.text}</dd>
                </div>
              )}
            </dl>
            {synced?.isError && <p class="small notice notice-error" role="alert">{synced.text}</p>}
            <div class="switch-rows">
              {ALERT_SWITCHES.map(([kind, label, hint]) => (
                <SwitchRow
                  key={kind}
                  label={label}
                  // Due dates cover every service, so this one adds nothing while they are on.
                  hint={kind === 'safety' && prefs.due ? `${hint}. Service due dates already sends these.` : hint}
                  on={prefs[kind]}
                  disabled={!!busy}
                  onChange={(on) => run('switch', async () => { await setAlertPref(kind, on); return '' })}
                />
              ))}
            </div>
            <div class="settings-actions">
              <ConfirmButton
                class="btn btn-delete"
                label="Turn off"
                confirmLabel="Yes, turn off"
                busyLabel="Turning off…"
                onConfirm={async () => {
                  await disablePush()
                  setStatus('')
                }}
              />
              <button
                type="button"
                class="btn btn-secondary settings-test"
                disabled={!!busy}
                onClick={() => run('test', async () => { await sendTestPush(); return 'Sent. It should arrive in a few seconds.' })}
              >
                {busy === 'test' ? 'Sending…' : 'Send a test'}
              </button>
            </div>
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

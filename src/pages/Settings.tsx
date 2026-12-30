import { cloudConfigured, logout, useCheckSyncOnOpen, useCloudUser, useSyncState } from '../db/cloud'
import { db } from '../db/db'
import { openSignIn } from '../db/signIn'
import { deleteVehicle } from '../db/vehicles'
import { useQuery } from '../db/useQuery'
import { formatShortDate, localDateISO } from '../domain/format'
import { vehicleLabel } from '../domain/vehicle'
import { ChevronRightIcon } from '../components/icons'
import { ConfirmButton, PageHeader } from '../components/ui'
import { AndroidInstallCard } from '../components/AndroidInstallCard'
import { OpeningCard } from '../components/OpeningCard'
import { ThemeCard } from '../components/ThemeCard'
import { browserName, describeOpening, openings } from '../motion/openingTimes'
import { NotificationsCard } from '../components/NotificationsCard'
import { pushConfigured } from '../db/push'

declare const __COAST_BUILD__: string

// Settings tab: sync account (when Dexie Cloud is configured) + Backup &
// restore. Replaces the old "Synced as …" strip under the header and the
// Backup tab in the bottom nav.
export function Settings() {
  const lastBackup = useQuery(() => db.appMeta.get('lastBackupAt'))
  const lastBackupAt = typeof lastBackup?.value === 'string' ? lastBackup.value : null
  return (
    <section class="page">
      <PageHeader title="Settings" />

      {cloudConfigured && <SyncCard />}

      {pushConfigured() && <NotificationsCard />}

      <AndroidInstallCard />

      <ThemeCard />

      <OpeningCard />

      <VehiclesCard />

      <ul class="list">
        <li>
          <a class="list-row" href="#/backup">
            <span class="list-row-main">
              <span class="list-row-title">Back up &amp; restore</span>
              <span class="muted small">
                {lastBackupAt ? `Last backup: ${formatShortDate(localDateISO(new Date(lastBackupAt)))}` : 'No backup yet'}
              </span>
            </span>
            <ChevronRightIcon />
          </a>
        </li>
      </ul>

      <OpeningTimes />

      <p class="muted small settings-build">
        Coast · Build {__COAST_BUILD__} · {browserName(navigator.userAgent)}
      </p>
    </section>
  )
}

/** For when someone says Coast is slow: which step took the time, on this phone. */
function OpeningTimes() {
  const list = openings()
  if (!list.length) return null
  return (
    <details class="settings-openings muted small">
      <summary>How fast Coast opened</summary>
      <ul>
        {list.map((o) => (
          <li key={o.at}>
            {new Date(o.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} · {describeOpening(o)}
          </li>
        ))}
      </ul>
    </details>
  )
}

/** The one place a car can be deleted: rare and destructive, so it stays off
 * the car page. Deleting removes the car's whole history. */
function VehiclesCard() {
  const vehicles = useQuery(() => db.vehicles.toArray())
  if (!vehicles?.length) return null
  return (
    <div class="card box settings-cars">
      <div class="box-head"><h3>Vehicles</h3></div>
      <div class="box-body">{vehicles.map((v) => (
        <div key={v.id} class="box-row settings-cars-row">
          <span class="box-row-title">{vehicleLabel(v)}</span>
          <ConfirmButton
            class="btn-link btn-link-danger"
            label="Delete"
            confirmLabel="Yes, delete everything"
            busyLabel="Deleting…"
            removes=".settings-cars-row"
            onConfirm={() => deleteVehicle(v.id)}
          />
        </div>
      ))}</div>
    </div>
  )
}

function SyncCard() {
  const user = useCloudUser()
  const { state, lastSynced } = useSyncState()
  useCheckSyncOnOpen(!!user?.isLoggedIn)
  if (user === undefined) return null // still resolving initial auth state

  return (
    <div class="card box settings-sync">
      <div class="box-head"><h3>Sync</h3></div>
      <div class="box-body">
      <p class="muted small">
        {user.isLoggedIn
          ? `Synced as ${user.email ?? user.name ?? user.userId}`
          : 'Not signed in'}
      </p>
      {user.isLoggedIn && <p class="muted small">{syncStatus(state)}</p>}
      {user.isLoggedIn && lastSynced && <p class="muted small">Last checked {relativeTime(lastSynced)}</p>}
      {user.isLoggedIn ? (
        <ConfirmButton
          label="Sign out"
          confirmLabel="Sign out? Your cars leave this device until you sign in again."
          onConfirm={logout}
          class="btn-link"
        />
      ) : (
        <button type="button" class="btn-link btn-end" onClick={openSignIn}>Sign in to sync</button>
      )}
      </div>
    </div>
  )
}

function syncStatus(state: ReturnType<typeof useSyncState>['state']): string {
  if (!state) return 'Checking sync status…'
  if (state.phase === 'offline') return 'Offline. Will sync when you’re back online.'
  if (state.phase === 'error') return `Sync problem: ${shortError(state.error?.message)}`
  if (state.phase === 'in-sync') return 'Up to date'
  if (state.phase === 'pushing') return 'Saving changes…'
  if (state.phase === 'pulling') return 'Getting changes…'
  return 'Preparing sync…'
}

function shortError(message: string | undefined): string {
  const clean = message?.replace(/\s+/g, ' ').trim()
  if (!clean) return 'Please try again.'
  return clean.length > 88 ? `${clean.slice(0, 85)}…` : clean
}

function relativeTime(when: Date): string {
  const seconds = Math.max(0, Math.round((Date.now() - when.getTime()) / 1000))
  if (seconds < 60) return 'just now'
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} hr ago`
  const days = Math.floor(hours / 24)
  return `${days} day${days === 1 ? '' : 's'} ago`
}

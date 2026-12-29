import { useEffect, useState } from 'preact/hooks'
import { db } from './db'
import type { SyncState, UserLogin } from 'dexie-cloud-addon'

// Dexie Cloud is only wired up when a database URL is provided (see
// .env.local / CLAUDE.md) — without one, `cloudConfigured` stays false and
// the app behaves exactly as it did before this migration: fully local, no
// login option shown anywhere.
const databaseUrl = import.meta.env.VITE_DEXIE_CLOUD_URL as string | undefined
export const cloudConfigured = !!databaseUrl

if (databaseUrl) {
  db.cloud.configure({
    databaseUrl,
    // Optional login: the app must stay fully usable offline/local-only with
    // no account, per the migration plan. Logging in only adds sync on top.
    requireAuth: false,
    // Coast draws its own sign-in screen: db/signIn.ts answers every question.
    customLoginGui: true,
    // This table is local-only (see db/db.ts's constructor comment for why:
    // its primary keys are deterministic, not globally unique across users,
    // and it holds no user-entered data worth syncing).
    unsyncedTables: ['appMeta'],
  })
}

export function logout(): void {
  // Clears every table on this device. It rejects when the person decides to
  // stay signed in because something had not synced yet.
  db.cloud.logout().catch((err: unknown) => console.warn('[sign-out]', err))
}

// Whatever data already exists locally when a user first logs in (a fresh
// install's seeded vehicles, or years of prior local-only history) is
// automatically "claimed" into their private realm — Dexie Cloud's own sync
// engine stamps owner/realmId on any pre-existing row that doesn't have one
// yet, the first time it syncifies tables after a login (verified by reading
// dexie-cloud-addon's source: modifyLocalObjectsWithNewUserId() runs from the
// internal sync() flow whenever there's a logged-in user and tables pending
// syncification — no app-level migration code needed here).

// Mirrors the subscribe/cleanup pattern in db/useQuery.ts, but subscribes to
// db.cloud.currentUser — a plain rxjs BehaviorSubject, not a Dexie liveQuery.
export function useCloudUser(): UserLogin | undefined {
  const [user, setUser] = useState<UserLogin>()
  useEffect(() => {
    if (!cloudConfigured) return
    const sub = db.cloud.currentUser.subscribe((u) => setUser(u))
    return () => sub.unsubscribe()
  }, [])
  return user
}

/**
 * Ask the server for changes now. Dexie Cloud only runs a sync when something
 * changed (a local edit or a server push), so on a quiet phone its "last
 * synced" stamp can sit for days even though sync is healthy. Pulling when
 * Settings opens (and when the app returns to the foreground) makes the stamp
 * reflect a real, recent check.
 */
export function useCheckSyncOnOpen(active: boolean): void {
  useEffect(() => {
    if (!cloudConfigured || !active) return
    const check = () => { db.cloud.sync({ purpose: 'pull', wait: false }).catch(() => {}) }
    check()
    const onVisible = () => { if (document.visibilityState === 'visible') check() }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [active])
}

/** Reactive sync health for Settings. Timestamp is the last persisted server sync. */
export function useSyncState(): { state: SyncState | undefined; lastSynced: Date | undefined } {
  const [state, setState] = useState<SyncState>()
  const [lastSynced, setLastSynced] = useState<Date>()
  useEffect(() => {
    if (!cloudConfigured) return
    const stateSub = db.cloud.syncState.subscribe(setState)
    const persistedSub = db.cloud.persistedSyncState.subscribe((persisted) => {
      setLastSynced(persisted?.timestamp)
    })
    return () => {
      stateSub.unsubscribe()
      persistedSub.unsubscribe()
    }
  }, [])
  return { state, lastSynced }
}

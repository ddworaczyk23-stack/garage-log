import type Dexie from 'dexie'

// Opening the database must never wait for the internet.
//
// Until a device has finished its first sync, the Dexie Cloud addon runs that
// sync INSIDE the database's "ready" step, and Dexie holds every read and write
// until "ready" ends. On a slow or stuck connection the whole app hangs: the
// loading screen never leaves, "Adding…" never ends, a car page stays empty.
// It isn't only the first launch: a phone can drop the database connection
// while Coast is in the background, and reopening runs the same step again.
//
// So the wait is cut short once everything local is loaded. The sync itself
// carries on behind the app, exactly like every later sync does. With nobody
// signed in there are no cars to wait for, so then it doesn't wait at all.
//
// The step also begins by asking the browser for its service workers, and can
// sit there while the browser is busy installing an update. The answer is only
// used with `tryUseServiceWorker`, which Coast leaves off, so it isn't asked.

/** How long the first sync may still hold a signed-in person's app, once local data is loaded.
 *  Enough for a normal connection to bring a signed-in person's cars first. */
export const FIRST_SYNC_WAIT_MS = 1000

type ReadyHandler = (db: Dexie) => unknown

/**
 * Both must be read from the database before anything may be saved: a change
 * saved while the addon still thinks nobody is signed in would not be synced.
 * Each repeats its old value on subscribing, so the second one is the real one.
 */
function whenLocalStateLoaded(db: Dexie, then: () => void): () => void {
  let missing = 2
  const subs = [db.cloud.currentUser, db.cloud.persistedSyncState].map((source) => {
    let seen = 0
    return (source as { subscribe(next: () => void): { unsubscribe(): void } }).subscribe(() => {
      if (++seen === 2 && --missing === 0) then()
    })
  })
  return () => subs.forEach((s) => s.unsubscribe())
}

/** The addon asks at the very start of its step, before it first waits, so
 *  the stand-in answer is gone again before anything else can see it. */
function withoutServiceWorkers<T>(run: () => T): T {
  const workers = globalThis.navigator?.serviceWorker
  if (!workers) return run()
  Object.defineProperty(workers, 'getRegistrations', { value: async () => [], configurable: true })
  try {
    return run()
  } finally {
    delete (workers as Partial<ServiceWorkerContainer>).getRegistrations // back to the browser's own
  }
}

export function cutShort(handler: ReadyHandler, waitMs = FIRST_SYNC_WAIT_MS): ReadyHandler {
  return (db) =>
    new Promise<void>((resolve, reject) => {
      let timer: ReturnType<typeof setTimeout> | undefined
      const stop = whenLocalStateLoaded(db, () => {
        if (db.cloud.currentUser.value?.isLoggedIn) timer = setTimeout(resolve, waitMs)
        else resolve()
      })
      Promise.resolve(withoutServiceWorkers(() => handler(db)))
        .then(() => resolve(), reject)
        .finally(() => {
          clearTimeout(timer)
          stop()
        })
    })
}

/** Wraps an addon so the "ready" steps it registers can't hold the database. */
export function openOffline(addon: (db: Dexie) => void): (db: Dexie) => void {
  return (db) => {
    const ready = db.on.ready as unknown as { subscribe(fn: ReadyHandler, sticky?: boolean): void }
    const subscribe = ready.subscribe
    ready.subscribe = (fn, sticky) => subscribe(cutShort(fn), sticky)
    try {
      addon(db)
    } finally {
      ready.subscribe = subscribe
    }
  }
}

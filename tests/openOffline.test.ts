import Dexie from 'dexie'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FIRST_SYNC_WAIT_MS, openOffline } from '../src/db/openOffline'

// A stand-in for the Dexie Cloud addon: loads its local state, then runs a
// first sync that never gets an answer. Like the real one, it does both inside
// a sticky "ready" step, which Dexie waits for before any read or write.
function source(value?: unknown) {
  const seen = new Set<() => void>()
  return {
    value,
    subscribe(next: () => void) {
      seen.add(next)
      next() // repeats the old value, like a BehaviorSubject
      return { unsubscribe: () => void seen.delete(next) }
    },
    emit: () => seen.forEach((next) => next()),
    seen,
  }
}

function setup(firstSync: () => Promise<void>, loadLocal = true, isLoggedIn = true) {
  const currentUser = source({ isLoggedIn })
  const persistedSyncState = source()
  const addon = (db: Dexie) => {
    Object.assign(db, { cloud: { currentUser, persistedSyncState } })
    db.on('ready', async () => {
      if (loadLocal) {
        currentUser.emit()
        persistedSyncState.emit()
      }
      await firstSync()
    }, true)
  }
  const db = new Dexie(`open-${Math.random()}`, { addons: [openOffline(addon)] })
  db.version(1).stores({ cars: 'id' })
  return { db, currentUser, persistedSyncState }
}

const settled = (p: PromiseLike<unknown>, ms: number) =>
  Promise.race([Promise.resolve(p).then(() => true), new Promise<boolean>((r) => setTimeout(() => r(false), ms))])
const never = () => new Promise<void>(() => {})

let open: Dexie | undefined
afterEach(() => open?.close())

describe('openOffline', () => {
  it('opens, saves and reads while the first sync is stuck', async () => {
    const { db, currentUser, persistedSyncState } = setup(never)
    open = db
    const add = db.table('cars').add({ id: 'a' })
    expect(await settled(add, FIRST_SYNC_WAIT_MS + 1000)).toBe(true)
    expect(await db.table('cars').count()).toBe(1)
    expect(currentUser.seen.size + persistedSyncState.seen.size).toBeGreaterThan(0) // the sync carries on
  })

  it('does the same when the phone dropped the connection and it reopens', async () => {
    const { db } = setup(never)
    open = db
    await db.open()
    db.close({ disableAutoOpen: false })
    expect(await settled(db.table('cars').toArray(), FIRST_SYNC_WAIT_MS + 1000)).toBe(true)
  })

  it('does not wait at all when the first sync is quick', async () => {
    const sync = vi.fn(async () => {})
    const { db, currentUser } = setup(sync)
    open = db
    const t = performance.now()
    await db.open()
    expect(performance.now() - t).toBeLessThan(FIRST_SYNC_WAIT_MS / 2)
    expect(sync).toHaveBeenCalledOnce()
    expect(currentUser.seen.size).toBe(0)
  })

  it('does not wait for the first sync when nobody is signed in', async () => {
    const { db } = setup(never, true, false)
    open = db
    expect(await settled(db.open(), FIRST_SYNC_WAIT_MS / 2)).toBe(true)
  })

  it('never opens early before it knows who is signed in', async () => {
    const { db } = setup(never, false)
    open = db
    expect(await settled(db.open(), FIRST_SYNC_WAIT_MS + 500)).toBe(false)
  })
})

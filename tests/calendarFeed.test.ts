import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '../src/db/db'
import { recordCompletedEvent, recordOdometerReading } from '../src/db/events'
import { addVehicle } from '../src/db/vehicleOnboarding'
import { disableFeed, enableFeed, feedLinks, getFeedState, pushFeed } from '../src/db/calendarFeed'
import { handle, type FeedStore } from '../worker/calendar-feed/src/index'
import { sqliteStore } from './feedWorkerDb'
import { collectCalendarItems } from '../src/db/calendarExport'
import { exportGarage, importGarage } from '../src/db/backup'
import { localDateISO } from '../src/domain/format'

// The app's feed code talks to the REAL Worker code over a fake fetch, with an
// in-memory KV, so the whole round trip (claim, upload, skip-if-unchanged,
// delete) is exercised without a network.

const BASE = 'https://feed.test'
let store: FeedStore
let puts: number
// When set, PUTs wait on this before reaching the Worker (to hold a push in flight).
let gate: Promise<void> | null

beforeEach(async () => {
  await Promise.all([
    db.vehicles.clear(),
    db.odometerReadings.clear(),
    db.events.clear(),
    db.reminderRules.clear(),
    db.appMeta.clear(),
  ])
  store = sqliteStore()
  puts = 0
  gate = null
  vi.stubEnv('VITE_CALENDAR_FEED_URL', `${BASE}/`)
  vi.stubGlobal('location', { origin: 'https://app.test', pathname: '/' })
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (init.method === 'PUT') {
      puts++
      if (gate) await gate
    }
    return handle(new Request(url, init), store)
  })
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

async function carWithHistory() {
  const { vehicle } = await addVehicle({
    identity: { year: 2020, make: 'Ford', model: 'F-150', trim: 'STX' },
    engine: '2.7L EcoBoost V6',
    drivetrain: '4WD',
  })
  const today = new Date()
  const iso = (daysAgo: number) => {
    const d = new Date(today)
    d.setDate(d.getDate() - daysAgo)
    return localDateISO(d)
  }
  await recordOdometerReading(vehicle.id, 90000, iso(5))
  await recordCompletedEvent({
    vehicleId: vehicle.id,
    kind: 'maintenance',
    date: iso(90),
    odometerMiles: 86000,
    category: 'oil-change',
    title: 'Oil change',
    cost: 60,
    documentIds: [],
  })
  return vehicle
}

async function servedIcs(): Promise<string | null> {
  const s = await getFeedState()
  if (!s) return null
  const res = await fetch(feedLinks(s).https, { method: 'GET' })
  return res.ok ? res.text() : null
}

describe('calendar feed', () => {
  it('enable uploads the calendar and serves it at the feed link', async () => {
    await carWithHistory()
    const s = await enableFeed()
    expect(s.feedId).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(s.writeKey).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(s.lastPush).toBeTruthy()
    expect(feedLinks(s).https).toBe(`${BASE}/feed/${s.feedId}.ics`)
    expect(feedLinks(s).webcal).toBe(`webcal://feed.test/feed/${s.feedId}.ics`)
    const ics = await servedIcs()
    expect(ics).toContain('BEGIN:VCALENDAR')
    expect(ics).toContain('F-150 STX: Engine oil & filter')
  })

  it('skips the upload when nothing changed, re-uploads when data changes', async () => {
    const v = await carWithHistory()
    await enableFeed()
    expect(puts).toBe(1)
    await pushFeed()
    expect(puts).toBe(1)
    // A fresh oil change moves the due date: the served file must follow.
    const before = await servedIcs()
    await recordCompletedEvent({
      vehicleId: v.id,
      kind: 'maintenance',
      date: localDateISO(new Date()),
      odometerMiles: 90000,
      category: 'oil-change',
      title: 'Oil change',
      cost: 60,
      documentIds: [],
    })
    await pushFeed()
    expect(puts).toBe(2)
    expect(await servedIcs()).not.toBe(before)
  })

  it('a passed event stays only if the calendar was already on that day', async () => {
    const { vehicle } = await addVehicle({
      identity: { year: 2020, make: 'Ford', model: 'F-150', trim: 'STX' },
      engine: '2.7L EcoBoost V6',
      drivetrain: '4WD',
    })
    const iso = (days: number) => {
      const d = new Date()
      d.setDate(d.getDate() + days)
      return localDateISO(d)
    }
    await recordOdometerReading(vehicle.id, 90000, iso(-20))
    // At 36,500 mi a year: rotation ran out 3 days ago, the oil change is 3 days ahead.
    await db.vehicles.update(vehicle.id, { annualMileageOverride: 36500 })
    const rules = await db.reminderRules.where('vehicleId').equals(vehicle.id).toArray()
    const due = async (category: string, miles: number) => {
      const rule = rules.find((r) => r.category === category)!
      await db.reminderRules.update(rule.id, { customIntervalMiles: 5000, lastDoneDate: iso(-60), lastDoneMiles: miles - 5000 })
    }
    await due('tire-rotation', 91700)
    await due('oil-change', 92300)
    const dates = (items: { date: string }[]) => items.map((it) => it.date)
    const soon = (items: { date: string }[]) => dates(items).filter((d) => d <= iso(3))
    expect(soon(await collectCalendarItems(vehicle.id, new Date(), iso(-10)))).toEqual([iso(-3)])
    expect(soon(await collectCalendarItems(vehicle.id, new Date(), iso(0)))).toEqual([iso(3)])
    expect(soon(await collectCalendarItems(vehicle.id, new Date()))).toEqual([iso(3)])
  })

  it('pushFeed is a no-op while the feed is off', async () => {
    await carWithHistory()
    await pushFeed()
    expect(puts).toBe(0)
  })

  it('enable twice keeps the same link', async () => {
    const a = await enableFeed()
    const b = await enableFeed()
    expect(b.feedId).toBe(a.feedId)
  })

  it('disable deletes the server copy and forgets the feed', async () => {
    await carWithHistory()
    const s = await enableFeed()
    await disableFeed()
    expect(await getFeedState()).toBeNull()
    const res = await fetch(feedLinks(s).https, { method: 'GET' })
    expect(res.status).toBe(404)
  })

  it('Stop sharing waits for an in-flight push, and the push cannot bring the feed back', async () => {
    await carWithHistory()
    const s = await enableFeed()
    let release!: () => void
    gate = new Promise((r) => (release = r))
    const push = pushFeed(true)
    const stop = disableFeed()
    await Promise.resolve()
    release()
    await push
    await stop
    expect(await getFeedState()).toBeNull()
    const res = await fetch(feedLinks(s).https, { method: 'GET' })
    expect(res.status).toBe(404)
  })

  it('backups leave out the feed, and a restore keeps this device\'s feed', async () => {
    await carWithHistory()
    const before = await enableFeed()
    const backup = await exportGarage()
    expect(backup.data.appMeta.some((r) => r.key === 'calendarFeed')).toBe(false)
    // An older backup that carries some other feed record must not replace ours.
    backup.data.appMeta.push({ key: 'calendarFeed', value: { feedId: 'x'.repeat(43), writeKey: 'y'.repeat(43) } })
    await importGarage(backup)
    expect((await getFeedState())?.feedId).toBe(before.feedId)
  })
})

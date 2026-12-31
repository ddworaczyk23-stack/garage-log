import { timedFetch, withTimeout } from '../services/timedFetch'
import { db } from './db'
import { liveQuery } from 'dexie'
import { collectCalendarItems } from './calendarExport'
import { localDateISO } from '../domain/format'
import {
  buildUploadAlerts,
  DEFAULT_ALERT_PREFS,
  offerReminders,
  pushSupport,
  randomToken,
  urlBase64ToBytes,
  type AlertPrefs,
  type PushSupport,
} from '../domain/push'

// Web push notifications. The app asks the browser for permission, subscribes
// with the server's public (VAPID) key, and hands the subscription to a tiny
// Worker (worker/push) that can then send this device a notification. So far
// it sends a test, plus due-date alerts: the app uploads a short list of future
// alerts and the Worker sends each at 9am Eastern on its date. Each kind of
// alert has its own switch (AlertPrefs).
//
// Off unless VITE_PUSH_URL and VITE_VAPID_PUBLIC_KEY are set at build time.
// Like the calendar feed, the device's record lives in appMeta (local, never
// synced) and is kept OUT of backups: a restore must not strand a device
// whose subscription belongs to its own browser.

/** appMeta key of this device's push record. Device-only: kept out of backups. */
export const PUSH_KEY = 'pushSub'

export interface PushState {
  id: string
  key: string
  /** Which alert kinds are on. Missing = all on (DEFAULT_ALERT_PREFS). */
  prefs?: AlertPrefs
  /** Hash of the last uploaded alert list, to skip identical uploads. */
  lastHash?: string
  /** Day service alerts were switched on; missing on records older than this field. */
  since?: string
}

/** appMeta key of the last upload's outcome. Kept apart from PUSH_KEY on purpose:
 * startPushSync() watches the push record, so writing the outcome there would
 * make a failed upload schedule its own retry, forever. Device-only, like PUSH_KEY. */
export const PUSH_STATUS_KEY = 'pushSyncStatus'

export interface PushSyncStatus {
  /** ISO time the Worker last accepted this device's alert list. */
  lastSyncAt?: string
  /** Plain-language reason the last upload failed; cleared by the next success. */
  lastError?: string
  /** ISO time of that failure. */
  lastErrorAt?: string
}

export async function getPushSyncStatus(): Promise<PushSyncStatus> {
  return ((await db.appMeta.get(PUSH_STATUS_KEY))?.value as PushSyncStatus | undefined) ?? {}
}

async function setSyncStatus(patch: PushSyncStatus): Promise<void> {
  const prev = await getPushSyncStatus()
  await db.appMeta.put({ key: PUSH_STATUS_KEY, value: { ...prev, ...patch } })
}

export function alertPrefs(state: PushState | null): AlertPrefs {
  return { ...DEFAULT_ALERT_PREFS, ...state?.prefs }
}

const PUSH_DEBOUNCE_MS = 5000

function baseUrl(): string | null {
  const url = import.meta.env.VITE_PUSH_URL as string | undefined
  return url ? url.replace(/\/+$/, '') : null
}

function vapidKey(): string | null {
  return (import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined) || null
}

export function pushConfigured(): boolean {
  return !!baseUrl() && !!vapidKey()
}

function platform(): { isIos: boolean; isAndroid: boolean; isStandalone: boolean } {
  const nav = navigator as Navigator & { standalone?: boolean }
  return {
    isIos: /iphone|ipad|ipod/i.test(navigator.userAgent),
    isAndroid: /android/i.test(navigator.userAgent),
    isStandalone: nav.standalone === true || window.matchMedia('(display-mode: standalone)').matches,
  }
}

export function currentPushSupport(): PushSupport {
  return pushSupport({
    hasPushManager: 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window,
    ...platform(),
  })
}

/**
 * iPhone or iPad, in Safari and not the Home Screen app. The two keep separate
 * storage, so cars added in one never show in the other.
 */
export function inIosBrowser(): boolean {
  const env = platform()
  return import.meta.env.MODE !== 'capacitor' && env.isIos && !env.isStandalone
}

/** Android, in a browser tab and not the Home Screen app. */
export function inAndroidBrowser(): boolean {
  const env = platform()
  return import.meta.env.MODE !== 'capacitor' && env.isAndroid && !env.isStandalone
}

const REMINDERS_SEEN_KEY = 'remindersOfferSeen'

/** Whether Home should offer reminders (components/HomeOffers.tsx). */
export async function shouldOfferReminders(hasHistory: boolean): Promise<boolean> {
  if (!pushConfigured()) return false
  const [state, seen] = await Promise.all([getPushState(), db.appMeta.get(REMINDERS_SEEN_KEY)])
  const support = currentPushSupport()
  return offerReminders({
    hasHistory,
    support,
    on: !!state,
    declined: !!seen,
    blocked: support === 'ready' && Notification.permission === 'denied',
  })
}

export function declineReminders(): void {
  void db.appMeta.put({ key: REMINDERS_SEEN_KEY, value: true }).catch(() => {})
}

export async function getPushState(): Promise<PushState | null> {
  const rec = await db.appMeta.get(PUSH_KEY)
  return (rec?.value as PushState | undefined) ?? null
}

/** The service worker, or an error: `ready` never settles if it failed to install. */
function workerReady(): Promise<ServiceWorkerRegistration> {
  return withTimeout(
    navigator.serviceWorker.ready,
    'Coast is still setting up on this phone. Close it, open it again, then try again.',
  )
}

async function call(method: string, path: string, state: PushState, body?: unknown): Promise<Response> {
  try {
    return await timedFetch(`${baseUrl()}/sub/${state.id}${path}`, {
      method,
      headers: { Authorization: `Bearer ${state.key}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    })
  } catch {
    // No signal, or no answer in time. The browser's own words help nobody.
    throw new Error('Could not reach the server. Check your signal and try again.')
  }
}

/**
 * Ask permission, subscribe, and register with the Worker. Must be called from
 * a tap (browsers, iOS especially, refuse the permission prompt otherwise).
 * Throws an Error with a plain-language message on failure.
 */
export async function enablePush(): Promise<PushState> {
  const base = baseUrl()
  const key = vapidKey()
  if (!base || !key) throw new Error('Notifications are not set up in this build.')
  if (currentPushSupport() !== 'ready') throw new Error('This browser cannot receive notifications.')

  const permission = await Notification.requestPermission()
  // Closed without an answer: the phone will ask again on the next tap.
  if (permission === 'default') throw new Error('Notifications are still off. Tap the button again and choose Allow.')
  if (permission !== 'granted') {
    throw new Error('Notifications are blocked. Turn them on for Coast in your phone settings, then try again.')
  }

  const reg = await workerReady()
  const sub = await withTimeout(
    reg.pushManager.subscribe({
      userVisibleOnly: true, // required by Safari and Chrome
      applicationServerKey: urlBase64ToBytes(key) as BufferSource,
    }),
    'Your phone took too long to sign up for notifications. Check your signal and try again.',
  )

  const state = (await getPushState()) ?? { id: randomToken(), key: randomToken(), since: localDateISO(new Date()) }
  const res = await call('POST', '', state, sub.toJSON())
  if (!res.ok) {
    await sub.unsubscribe().catch(() => {})
    throw new Error(`Could not register this phone (${res.status}).`)
  }
  await db.appMeta.put({ key: PUSH_KEY, value: state })
  // Best effort: the alerts catch up on the next change or app open if this fails
  // (the reason is saved on the push record and shown in Settings).
  await pushAlerts(true).catch(() => {})
  return (await getPushState()) ?? state
}

/** Ask the Worker to send this device one test notification. */
export async function sendTestPush(): Promise<void> {
  const state = await getPushState()
  if (!state) throw new Error('Turn notifications on first.')
  const res = await call('POST', '/test', state)
  if (res.status === 410 || res.status === 404) {
    // The phone dropped its subscription; start over cleanly.
    await db.appMeta.delete(PUSH_KEY)
    throw new Error('This phone stopped accepting notifications. Turn them on again.')
  }
  if (!res.ok) throw new Error(`The test did not go through (${res.status}).`)
}

/** Turn notifications off: unsubscribe in the browser, delete on the server, forget here. */
export async function disablePush(): Promise<void> {
  const state = await getPushState()
  if (!state) return
  const reg = await workerReady()
  const sub = await reg.pushManager.getSubscription()
  await sub?.unsubscribe().catch(() => {})
  if (baseUrl()) {
    const res = await call('DELETE', '', state)
    if (!res.ok && res.status !== 404) throw new Error(`Could not turn off (${res.status}).`)
  }
  // First, so Home never asks someone who just turned them off.
  await db.appMeta.put({ key: REMINDERS_SEEN_KEY, value: true })
  await db.appMeta.delete(PUSH_KEY)
  await db.appMeta.delete(PUSH_STATUS_KEY)
}

// Alert uploads run one at a time so a slow upload can't overwrite a newer one
// or re-save state after "Turn off".
let queue: Promise<unknown> = Promise.resolve()
function serial<T>(fn: () => Promise<T>): Promise<T> {
  const next = queue.catch(() => {}).then(fn)
  queue = next
  return next
}

async function hash(s: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** Re-read the record and merge `patch` into it (prefs may have changed mid-upload). */
async function patchState(patch: Partial<PushState>): Promise<void> {
  const latest = await getPushState()
  if (latest) await db.appMeta.put({ key: PUSH_KEY, value: { ...latest, ...patch } })
}

async function pushAlertsNow(force: boolean): Promise<void> {
  const state = await getPushState()
  if (!state || !baseUrl()) return
  try {
    const asOf = new Date()
    const backup = (await db.appMeta.get('lastBackupAt'))?.value
    const alerts = buildUploadAlerts({
      items: await collectCalendarItems(undefined, asOf, state.since ?? ''),
      vehicles: await db.vehicles.toArray(),
      // Mileage logged with a service counts as a reading too (as in the reminder engine).
      readings: [...(await db.odometerReadings.toArray()), ...(await db.events.toArray())],
      lastBackupAt: typeof backup === 'string' ? backup : null,
      prefs: alertPrefs(state),
      asOf,
    })
    const h = await hash(JSON.stringify(alerts))
    if (!force && h === state.lastHash) return
    const res = await call('PUT', '/alerts', state, { alerts })
    if (res.status === 404 || res.status === 410) {
      // The server forgot this phone; the next test or "turn on" repairs it.
      throw new Error('The server no longer has this phone. Turn notifications off and on again.')
    }
    if (!res.ok) throw new Error(`The server refused the alert list (${res.status}).`)
    await patchState({ lastHash: h })
    await setSyncStatus({ lastSyncAt: new Date().toISOString(), lastError: undefined, lastErrorAt: undefined })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Alert upload failed.'
    await setSyncStatus({ lastError: message, lastErrorAt: new Date().toISOString() }).catch(() => {})
    throw err
  }
}

/** Upload the alert list if it changed. No-op while notifications are off. */
export function pushAlerts(force = false): Promise<void> {
  return serial(() => pushAlertsNow(force))
}

/** Switch one kind of alert on or off, and update the server right away. */
export async function setAlertPref(kind: keyof AlertPrefs, on: boolean): Promise<void> {
  const state = await getPushState()
  if (!state) return
  const restart = on && (kind === 'due' || kind === 'safety') ? { since: localDateISO(new Date()) } : {}
  await db.appMeta.put({ key: PUSH_KEY, value: { ...state, ...restart, prefs: { ...alertPrefs(state), [kind]: on } } })
  await pushAlerts(true)
}

/**
 * Keep the server's alert list current: upload on start, after data changes
 * (debounced) and when the app returns to the foreground (projected dates move
 * daily). While notifications are off the watch reads only the push record.
 */
export function startPushSync(): void {
  if (!pushConfigured()) return
  // The failure is saved on the push record (lastError), where Settings shows it.
  const quiet = () => pushAlerts().catch((err) => console.warn('[push] alert sync failed', err))
  let timer: ReturnType<typeof setTimeout> | undefined
  let first = true
  liveQuery(async () => {
    if (!(await getPushState())) return null
    return Promise.all([
      db.vehicles.toArray(),
      db.events.toArray(),
      db.odometerReadings.toArray(),
      db.reminderRules.toArray(),
      db.appMeta.get('lastBackupAt'),
    ])
  }).subscribe({
    next: (watched) => {
      if (!watched) return
      if (first) {
        first = false
        quiet()
        return
      }
      clearTimeout(timer)
      timer = setTimeout(quiet, PUSH_DEBOUNCE_MS)
    },
    error: () => {},
  })
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') quiet()
  })
}

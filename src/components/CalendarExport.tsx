import { useState } from 'preact/hooks'
import { collectCalendarItems } from '../db/calendarExport'
import { db } from '../db/db'
import { disableFeed, enableFeed, feedConfigured, feedLinks, type FeedState } from '../db/calendarFeed'
import { useQuery } from '../db/useQuery'
import { buildCalendar, calendarText, type CalendarItem } from '../domain/calendar'
import { formatShortDate, localDateISO } from '../domain/format'
import { ConfirmButton, InfoTip, useBackCloses } from './ui'
import { saveFile } from './saveFile'

// "Add to Calendar": exports upcoming due dates (from the projected mileage)
// as an .ics file so the phone's Calendar app delivers the reminders, with no
// server involved (domain/calendar.ts). It's a snapshot, so we remember when
// it was last exported (per device, localStorage) and suggest re-adding.
//
// Items load when the sheet opens, NOT on the button tap: iOS Safari drops the
// tap's user activation across an IndexedDB await, so share/clipboard called
// after one can be refused.

const LAST_EXPORT_KEY = 'gl_calendar_exported'

function readLastExport(): string | null {
  try {
    return localStorage.getItem(LAST_EXPORT_KEY)
  } catch {
    return null
  }
}

interface Loaded {
  asOf: Date
  items: CalendarItem[]
}

/** The phone's Back button closes the popup instead of leaving the page. */
function BackCloses({ onBack }: { onBack: () => void }) {
  useBackCloses(onBack)
  return null
}

export function CalendarExport({ vehicleId }: { vehicleId?: string }) {
  const [last, setLast] = useState(readLastExport)
  const [status, setStatus] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  // undefined = loading, null = failed to load
  const [loaded, setLoaded] = useState<Loaded | null | undefined>(undefined)
  const [feedBusy, setFeedBusy] = useState(false)
  const [feedStatus, setFeedStatus] = useState<string | null>(null)
  // Which subscribe link panel is showing (after its button was tapped).
  const [linkFor, setLinkFor] = useState<'apple' | 'google' | null>(null)
  const feed = useQuery(async () => ((await db.appMeta.get('calendarFeed'))?.value as FeedState | undefined) ?? null)

  async function openSheet() {
    setStatus(null)
    setLoaded(undefined)
    setOpen(true)
    try {
      const asOf = new Date()
      setLoaded({ asOf, items: await collectCalendarItems(vehicleId, asOf) })
    } catch {
      setLoaded(null)
    }
  }

  function close() {
    setOpen(false)
    setLinkFor(null)
    setFeedStatus(null)
  }

  async function turnOnFeed(): Promise<FeedState | null> {
    setFeedBusy(true)
    setFeedStatus(null)
    try {
      return await enableFeed()
    } catch {
      setFeedStatus("Couldn't reach the calendar server. Check your connection and try again.")
      return null
    } finally {
      setFeedBusy(false)
    }
  }

  async function subscribeApple() {
    const s = await turnOnFeed()
    if (!s) return
    // Show the link too: browsers with no webcal: handler (desktop, Android)
    // ignore the navigation silently.
    setLinkFor('apple')
    location.href = feedLinks(s).webcal
  }

  async function subscribeGoogle() {
    if (await turnOnFeed()) setLinkFor('google')
  }

  async function copyFeedLink(link: string) {
    try {
      await navigator.clipboard.writeText(link)
      setFeedStatus('Link copied.')
    } catch {
      setFeedStatus('Press and hold the link to copy it.')
    }
  }

  async function exportCalendar(l: Loaded) {
    const blob = new Blob([buildCalendar(l.items, l.asOf)], { type: 'text/calendar;charset=utf-8' })
    try {
      if (!(await saveFile(blob, 'car-maintenance.ics'))) return
    } catch {
      setStatus("Couldn't export the reminders. Try again.")
      close()
      return
    }
    const today = localDateISO(l.asOf)
    try {
      localStorage.setItem(LAST_EXPORT_KEY, today)
    } catch {
      /* per-device convenience only */
    }
    setLast(today)
    setStatus(`${l.items.length} reminder${l.items.length === 1 ? '' : 's'} exported.`)
    close()
  }

  async function copyCalendarText(l: Loaded) {
    const text = calendarText(l.items)
    try {
      if (navigator.share) {
        await navigator.share({ title: 'Car maintenance reminders', text })
      } else {
        await navigator.clipboard.writeText(text)
        setStatus('Copied. Paste it anywhere.')
      }
      close()
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return
      setStatus("Couldn't share or copy the reminders. Try again.")
      close()
    }
  }

  return (
    <div class="cal-export">
      <div class="cal-export-row">
        <button type="button" class="btn btn-secondary" onClick={openSheet}>
          Add reminders to Calendar
        </button>
        <InfoTip label="Calendar reminders">
          One alert at 9am on the due date. A car's services due within two weeks of each other share one event, on the first due date. The live calendar updates by itself. A downloaded file is a one-time copy.
        </InfoTip>
        {last && <span class="muted small">Last added {formatShortDate(last)}</span>}
      </div>
      {status && (
        <p class="muted small" role="status">
          {status}
        </p>
      )}
      {open && (
        <div class="modal-backdrop" onClick={close}>
          <BackCloses onBack={close} />
          <div
            class="modal-panel cal-export-sheet"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="calendar-export-title"
          >
            <div class="modal-head">
              <h3 id="calendar-export-title" class="modal-title">Add reminders to Calendar</h3>
              <button type="button" class="modal-close" aria-label="Close" onClick={close}>✕</button>
            </div>
            {feedConfigured() && feed !== undefined && (
              <div class="cal-export-live">
                <p class="eyebrow">Live calendar · updates itself</p>
                {!feed && (
                  <p class="muted small">
                    Shares car names, services and due dates through a private link. Covers both cars.
                  </p>
                )}
                <button type="button" class="btn" onClick={subscribeApple} disabled={feedBusy}>
                  {feedBusy ? 'Connecting…' : 'Apple Calendar'}
                </button>
                <p class="muted small">On the Subscribe screen, turn off Remove Alerts to keep the 9am alerts.</p>
                <button type="button" class="btn" onClick={subscribeGoogle} disabled={feedBusy}>
                  Google Calendar
                </button>
                {linkFor && feed && (
                  <div class="cal-export-link">
                    {linkFor === 'apple' ? (
                      <p class="muted small">Nothing opened? Add this link as a subscribed calendar.</p>
                    ) : (
                      <p class="muted small">
                        In a browser, open Google Calendar and paste this link under "From URL". Then, in that
                        calendar's settings, add an all-day notification. Updates take up to a day.
                      </p>
                    )}
                    <input type="text" readOnly value={feedLinks(feed).https} onFocus={(e) => e.currentTarget.select()} />
                    <button type="button" class="btn btn-secondary" onClick={() => copyFeedLink(feedLinks(feed).https)}>
                      Copy link
                    </button>
                    {linkFor === 'google' && (
                      <a
                        class="btn btn-secondary"
                        href="https://calendar.google.com/calendar/r/settings/addbyurl"
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Open Google Calendar
                      </a>
                    )}
                  </div>
                )}
                {feedStatus && (
                  <p class="muted small" role="status">
                    {feedStatus}
                  </p>
                )}
                {feed && (
                  <p class="muted small">
                    On{feed.lastPush ? ` · updated ${formatShortDate(localDateISO(new Date(feed.lastPush)))}` : ''}.{' '}
                    <ConfirmButton
                      label="Stop sharing"
                      confirmLabel="Stop sharing"
                      busyLabel="Stopping…"
                      onConfirm={async () => {
                        await disableFeed()
                        setLinkFor(null)
                        setFeedStatus('Stopped. Also remove the calendar from your phone.')
                      }}
                    />
                  </p>
                )}
                <p class="eyebrow">One-time copy</p>
              </div>
            )}
            {loaded === undefined && <p class="muted small">Preparing…</p>}
            {loaded === null && <p class="muted small">Could not load your reminders. Try again.</p>}
            {loaded && !loaded.items.length && (
              <p class="muted small">
                Nothing comes due in the next 12 months yet. Log some mileage or service history first.
              </p>
            )}
            {loaded && loaded.items.length > 0 && (
              <>
                <button type="button" class="btn btn-secondary" onClick={() => exportCalendar(loaded)}>
                  Download file
                </button>
                <p class="muted small">
                  {feed
                    ? 'You already have the live calendar. A file adds a second copy of every reminder, and it never updates.'
                    : "Won't update when dates change."}
                </p>
                <button type="button" class="btn btn-secondary" onClick={() => copyCalendarText(loaded)}>
                  Copy as text
                </button>
                <p class="muted small">Share to Notes or Messages.</p>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

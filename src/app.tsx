import { useEffect, useState } from 'preact/hooks'
import { CheckIcon, Nav } from './components/Nav'
import { Settings } from './pages/Settings'
import { SignIn } from './components/SignIn'
import { cloudConfigured } from './db/cloud'
import { mayPull, trackTyping } from './components/pullGuard'
import { ErrorBoundary } from './components/ui'
import { cameFromSystemSwipe, movePage, pageScroll, placePage, trackSystemSwipes } from './motion/pageMotion'
import { inCheck, pageMove } from './motion/route'
import { closeCheck, landSwipe, leavePage, trackSwipeBack } from './motion/swipeBack'
import { Dashboard } from './pages/Dashboard'
import { Vehicles } from './pages/Vehicles'
import { AddVehicle } from './pages/AddVehicle'
import { VehicleDetail } from './pages/VehicleDetail'
import { ServiceDetail } from './pages/ServiceDetail'
import { MilestoneDetail } from './pages/MilestoneDetail'
import { Check } from './pages/Check'
import { ShopBriefPage } from './pages/ShopBrief'
import { Documents } from './pages/Documents'
import { Costs } from './pages/Costs'
import { CatchUp } from './pages/CatchUp'
import { ImportHistory } from './pages/ImportHistory'
import { Backup } from './pages/Backup'
import { Privacy, Terms } from './pages/Legal'
import { Debug } from './pages/Debug'
import { TemplateAdmin } from './pages/TemplateAdmin'
import { ReminderDebug } from './pages/ReminderDebug'

// Tiny hash-based router.
//
// Hash routing (rather than the History API) is deliberate: it deep-links
// correctly on GitHub Pages / static hosts with no 404-rewrite config, and
// survives the `base: './'` relative-path setup. Routes:
//   #/                      -> Dashboard
//   #/vehicles              -> Vehicle list
//   #/add-vehicle           -> Add a new car (VIN or manual entry)
//   #/vehicle/<id>          -> Vehicle detail
//   #/service/<vehicleId:category> -> One service item: overview + its logged history
//   #/milestone/<vehicleId>/<miles> -> One milestone checkup (30k/60k/100k…) checklist
//   #/check                 -> Start a triage check (pick a vehicle)
//   #/check/<id>            -> …the triage flow for one vehicle
//   #/brief/<id>            -> Shop brief (id = concern id OR reminder-rule id)
//   #/documents             -> Cross-vehicle document browser
//   #/documents/<vehicleId> -> …pre-filtered to one vehicle
//   #/costs                 -> Cost summary (per-category spend)
//   #/import/<vehicleId>    -> Import past service history
//   #/catch-up/<vehicleId>  -> "When was it last done?", right after adding a car
//   #/settings              -> Settings (sync account, links to Backup)
//   #/backup                -> Backup & restore
//   #/privacy, #/terms      -> Privacy policy and terms (public links: keep them working)
//   #/debug                 -> IndexedDB debug view
const currentRoute = () => window.location.hash.replace(/^#/, '') || '/'

function useHashRoute(): string {
  const [route, setRoute] = useState(currentRoute)
  useEffect(() => {
    // Going back returns to the same place in the list. The browser's own
    // version fails here: the page is still empty when it tries.
    const left = new Map<string, number>()
    history.scrollRestoration = 'manual'
    trackSystemSwipes()
    const stopSwipes = trackSwipeBack()
    let from = currentRoute()
    let click: { tab: boolean; at: number } | null = null
    const onClick = (e: MouseEvent) => {
      click = { tab: !!(e.target as Element | null)?.closest?.('.bottom-nav'), at: performance.now() }
    }
    const onChange = () => {
      const to = currentRoute()
      const recent = click && performance.now() - click.at < 700 ? click : null
      click = null
      const back = leavePage(from, to) // first: it takes a picture of the page being left
      const kind = pageMove(from, to, recent?.tab ?? false, back)
      if (landSwipe()) {
        // The finger already moved the page.
      } else if (kind) {
        left.set(from, pageScroll())
        const y = kind === 'pop' || kind === 'close' ? (left.get(to) ?? 0) : 0
        if (cameFromSystemSwipe(!!recent)) placePage(y)
        else movePage(kind, y, inCheck(from) !== inCheck(to))
      }
      from = to
      setRoute(to)
    }
    window.addEventListener('click', onClick, true)
    window.addEventListener('hashchange', onChange)
    return () => {
      window.removeEventListener('click', onClick, true)
      window.removeEventListener('hashchange', onChange)
      stopSwipes()
    }
  }, [])
  return route
}

// Pull down at the top of the page to reload. Phones installed to the home
// screen have no built-in refresh, so this adds one. It never starts while a
// reload could lose something typed (components/pullGuard.ts).
const PULL_TO_REFRESH_PX = 80

function PullToRefresh() {
  const [pull, setPull] = useState(0)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let startY: number | null = null
    let dist = 0
    const typing = trackTyping()
    const onStart = (e: TouchEvent) => {
      const ok = window.scrollY <= 0 && e.touches.length === 1 && mayPull(currentRoute(), document, typing.fields)
      startY = ok ? e.touches[0].clientY : null
      dist = 0
    }
    const onMove = (e: TouchEvent) => {
      if (startY === null) return
      dist = Math.max(0, e.touches[0].clientY - startY)
      setPull(dist)
    }
    const onEnd = () => {
      if (startY !== null && dist >= PULL_TO_REFRESH_PX) {
        setBusy(true)
        setTimeout(() => window.location.reload(), 400)
      } else {
        setPull(0)
      }
      startY = null
    }
    window.addEventListener('touchstart', onStart, { passive: true })
    window.addEventListener('touchmove', onMove, { passive: true })
    window.addEventListener('touchend', onEnd)
    window.addEventListener('touchcancel', onEnd)
    return () => {
      typing.stop()
      window.removeEventListener('touchstart', onStart)
      window.removeEventListener('touchmove', onMove)
      window.removeEventListener('touchend', onEnd)
      window.removeEventListener('touchcancel', onEnd)
    }
  }, [])
  const show = busy || pull > 20
  return (
    <div
      class={`ptr${show ? ' show' : ''}${busy ? ' spin' : ''}`}
      role="status"
      aria-label={busy ? 'Refreshing' : undefined}
      style={busy ? undefined : { transform: `rotate(${Math.min(pull, 120) * 3}deg)` }}
    >
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round">
        <path d="M20 12a8 8 0 1 1-2.6-5.9" />
        <path d="M20 4v5h-5" />
      </svg>
    </div>
  )
}

export function App() {
  const route = useHashRoute()
  const check = inCheck(route)
  const ownScreen = check ? ' is-check' : ''
  useEffect(() => {
    // Android paints its status bar in this color, so it matches the header.
    const phone = matchMedia('(max-width: 1023px)').matches
    const color = check && phone ? '#1b5faa' : '#0f2a44'
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color)
  }, [check])

  let page
  if (route === '/vehicles') page = <Vehicles />
  else if (route === '/add-vehicle') page = <AddVehicle />
  else if (route.startsWith('/vehicle/'))
    page = <VehicleDetail id={route.slice('/vehicle/'.length)} />
  else if (route.startsWith('/service/'))
    page = <ServiceDetail id={decodeURIComponent(route.slice('/service/'.length))} />
  else if (route.startsWith('/milestone/')) {
    const [vehicleId, miles] = route.slice('/milestone/'.length).split('/')
    page = <MilestoneDetail vehicleId={decodeURIComponent(vehicleId ?? '')} miles={Number(miles)} />
  } else if (route === '/check') page = <Check />
  else if (route.startsWith('/check/')) page = <Check vehicleId={route.slice('/check/'.length)} />
  else if (route.startsWith('/brief/')) page = <ShopBriefPage id={route.slice('/brief/'.length)} />
  else if (route === '/documents') page = <Documents />
  else if (route.startsWith('/documents/'))
    page = <Documents initialVehicleId={route.slice('/documents/'.length)} />
  else if (route === '/costs') page = <Costs />
  else if (route.startsWith('/import/'))
    page = <ImportHistory vehicleId={route.slice('/import/'.length)} />
  else if (route.startsWith('/catch-up/'))
    page = <CatchUp key={route} vehicleId={route.slice('/catch-up/'.length)} />
  else if (route === '/backup') page = <Backup />
  else if (route === '/settings') page = <Settings />
  else if (route === '/privacy') page = <Privacy />
  else if (route === '/terms') page = <Terms />
  else if (route === '/debug') page = <Debug />
  else if (route === '/template') page = <TemplateAdmin />
  else if (route === '/reminders-debug') page = <ReminderDebug />
  else page = <Dashboard />

  return (
    <>
    <div class="app-shell">
      <PullToRefresh />
      <header class={`app-header${ownScreen}`}>
        <svg class="app-mark" viewBox="0 0 22 22" aria-hidden="true">
          <circle cx="11" cy="11" r="9" fill="none" stroke="currentColor" stroke-width="2.6" />
          <path
            d="M6.5 12.5c2-3.5 7-3.5 9-1"
            fill="none"
            stroke="currentColor"
            stroke-width="2.2"
            stroke-linecap="round"
          />
        </svg>
        <h1 class="app-title">Coast</h1>
        {check && (
          <div class="check-bar">
            <h1 class="check-bar-title">{CheckIcon} Check</h1>
            <button type="button" class="check-close" aria-label="Close Check" onClick={closeCheck}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">
                <path d="M6 6l12 12M18 6 6 18" />
              </svg>
            </button>
          </div>
        )}
      </header>
      <main
        class={`app-main${route === '/' || route.startsWith('/vehicle/') ? ' app-main-wide' : ''}${ownScreen}`}
      >
        {/* One key for every car page, so switching cars doesn't remount it
            (VehicleDetail keeps the old car up until the new one loads). */}
        <ErrorBoundary key={route.startsWith('/vehicle/') ? '/vehicle/' : route}>{page}</ErrorBoundary>
      </main>
      {/* Filled by motion/pageMotion.ts while a page change plays. */}
      <div class="page-ghost-slot" aria-hidden="true" />
      <Nav route={route} />
    </div>
    {cloudConfigured && <SignIn />}
    </>
  )
}

import { render } from 'preact'
import { App } from './app'
import { StartFailed } from './components/ErrorDetails'
import { watchInstallPrompt } from './components/installPrompt'
import { guardPageEnd } from './components/pageEnd'
import { seedIfEmpty } from './db/seed'
import { startFeedSync } from './db/calendarFeed'
import { startPushSync } from './db/push'
import { startSignIn } from './db/signIn'
import { startVisitCount } from './services/visitCount'
import { leaveSplashWhenReady, removeSplash } from './motion/splash'
import './styles/fonts'
import './styles/app.css'
import './styles/motion.css'

watchInstallPrompt()

/** Show the app after this long even if the database is still opening. The
 *  pages show their own placeholders until it answers. */
const DATABASE_WAIT_MS = 1500

async function boot() {
  // Best-effort request to make IndexedDB persistent so the browser is less
  // likely to evict maintenance history under storage pressure. Ignored on
  // browsers that don't support it (e.g. some iOS versions). Not waited for:
  // Firefox on Android asks the person first, and Coast must open meanwhile.
  navigator.storage?.persist?.().catch(() => {})

  const root = document.getElementById('app')!

  let failed = false
  const opening = seedIfEmpty().then(() => {
    startSignIn()
  }).catch((err) => {
    failed = true
    render(null, root)
    // IndexedDB can be unavailable (Safari private browsing, storage quota
    // errors, some older iOS versions) — without this, `render()` below
    // never runs and the page stays permanently blank with no explanation.
    removeSplash()
    console.error('[boot] failed to open/seed the database', err)
    render(<StartFailed error={err} />, root)
  })
  await Promise.race([opening, new Promise((resolve) => setTimeout(resolve, DATABASE_WAIT_MS))])
  if (failed) return

  render(<App />, root)
  leaveSplashWhenReady()
  guardPageEnd()
  startFeedSync()
  startPushSync()
  startVisitCount()
  // Constant-folded: the web build never includes the Capacitor plugin.
  if (import.meta.env.MODE === 'capacitor') {
    import('./db/localReminders').then((m) => m.startLocalReminders()).catch(() => {})
  }
}

boot()

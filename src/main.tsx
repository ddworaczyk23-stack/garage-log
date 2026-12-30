import { render } from 'preact'
import { App } from './app'
import { watchInstallPrompt } from './components/installPrompt'
import { guardPageEnd } from './components/pageEnd'
import { db } from './db/db'
import { seedIfEmpty } from './db/seed'
import { startFeedSync } from './db/calendarFeed'
import { startPushSync } from './db/push'
import { startSignIn } from './db/signIn'
import { markStep } from './motion/openingTimes'
import { leaveSplashWhenReady, removeSplash } from './motion/splash'
import './styles/fonts'
import './styles/app.css'
import './styles/motion.css'

watchInstallPrompt()

/** Show the app after this long even if the database is still opening. The
 *  pages show their own placeholders until it answers. */
const DATABASE_WAIT_MS = 1500

async function boot() {
  markStep('code')
  db.on('ready', () => markStep('database'))

  // Best-effort request to make IndexedDB persistent so the browser is less
  // likely to evict maintenance history under storage pressure. Ignored on
  // browsers that don't support it (e.g. some iOS versions). Not waited for:
  // Firefox on Android asks the person first, and Coast must open meanwhile.
  navigator.storage?.persist?.().catch(() => {})

  const root = document.getElementById('app')!

  let failed = false
  const opening = seedIfEmpty().then(() => {
    markStep('cars')
    startSignIn()
  }).catch((err) => {
    failed = true
    render(null, root)
    // IndexedDB can be unavailable (Safari private browsing, storage quota
    // errors, some older iOS versions) — without this, `render()` below
    // never runs and the page stays permanently blank with no explanation.
    removeSplash()
    console.error('[boot] failed to open/seed the database', err)
    root.innerHTML = `
      <div class="empty-state">
        <span class="empty-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4 2.8 20h18.4zM12 10v4.5M12 17.3v.1" /></svg></span>
        <p class="empty-title">Coast couldn't start</p>
        <p class="muted small">
          This browser's local storage may be unavailable (private browsing
          mode, or storage is full). Try a normal browsing window, or reload.
        </p>
      </div>
    `
  })
  await Promise.race([opening, new Promise((resolve) => setTimeout(resolve, DATABASE_WAIT_MS))])
  if (failed) return

  render(<App />, root)
  leaveSplashWhenReady()
  guardPageEnd()
  startFeedSync()
  startPushSync()
  // Constant-folded: the web build never includes the Capacitor plugin.
  if (import.meta.env.MODE === 'capacitor') {
    import('./db/localReminders').then((m) => m.startLocalReminders()).catch(() => {})
  }
}

boot()

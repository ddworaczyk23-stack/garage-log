import { useEffect, useState } from 'preact/hooks'

// Chrome on Android can add Coast in one tap, but only after it says so with an
// event, once per page load and often before the first screen is up. So it is
// caught here from the start and kept. Other browsers never send it, and the
// steps in InstallGuide.tsx cover those.

interface InstallEvent extends Event {
  prompt(): Promise<unknown>
}

let ready: InstallEvent | null = null
const watchers = new Set<() => void>()
function set(event: InstallEvent | null): void {
  ready = event
  for (const tell of watchers) tell()
}

export function watchInstallPrompt(): void {
  addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault() // Coast has its own button
    set(e as InstallEvent)
  })
  addEventListener('appinstalled', () => set(null))
}

/** Opens the phone's own "Install app?" question, or null if it can't. */
export function useInstallPrompt(): (() => void) | null {
  const [event, setEvent] = useState(ready)
  useEffect(() => {
    const tell = () => setEvent(ready)
    watchers.add(tell)
    tell() // it may have come since the first render
    return () => void watchers.delete(tell)
  }, [])
  if (!event) return null
  return () => {
    set(null) // each event works once; Chrome sends another if they say no
    void event.prompt().catch(() => {})
  }
}

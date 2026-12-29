// Which opening plays: the capybara pit stop, or just the ring over the hill
// (the "classic" one, David 2026-12-29: keep it to go back to). Remembered per
// device, because the opening is over before synced data would arrive.

const KEY = 'coast-opening'

export function capybaraOpening(): boolean {
  try {
    return localStorage.getItem(KEY) !== 'classic'
  } catch {
    return true
  }
}

export function setCapybaraOpening(on: boolean): void {
  try {
    if (on) localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, 'classic')
  } catch {
    /* storage is blocked: it stays as it is */
  }
}

/** The widest screen it is drawn for: phones, upright. */
export const PIT_STOP_MAX_WIDTH = 520

/** Only on a fresh open of the home page. A tapped notification or link opens
 *  another page, and that person wants to see it now. Not in Safari on an
 *  iPhone either: Coast sends them on to the Home Screen, where it plays. */
export function playsPitStop(o: { on: boolean; quick: boolean; route: string; width: number; iosBrowser: boolean }): boolean {
  return o.on && !o.quick && !o.iosBrowser && (o.route === '' || o.route === '/') && o.width <= PIT_STOP_MAX_WIDTH
}

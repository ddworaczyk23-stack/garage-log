// Pull-to-refresh reloads the whole app, so it must never run while a reload
// would throw away something the user entered. This decides when it may start.

/** Pages that are one long unsaved form, much of it filled in by taps. */
const FORM_ROUTES = ['/add-vehicle', '/import/', '/catch-up/', '/check/']

/** An open popup, an editor that is only on screen while in use, or a check that
 *  is under way (with one car it runs on /check itself). */
const EDITING = 'dialog[open], [aria-modal="true"], form, .chk-flowtop'

/** Losing one of these costs nothing (or a reload can't lose it). */
const HARMLESS = ['search', 'checkbox', 'radio', 'file']

type Field = { isConnected: boolean }

export function mayPull(route: string, root: Pick<ParentNode, 'querySelector'>, typedIn: Iterable<Field>): boolean {
  if (FORM_ROUTES.some((r) => route.startsWith(r))) return false
  if (root.querySelector(EDITING)) return false
  for (const field of typedIn) if (field.isConnected) return false
  return true
}

/**
 * Remembers every text field typed in. A field that is still on the page may
 * hold unsaved text; saving or leaving takes it off the page.
 */
export function trackTyping(): { fields: Set<Field>; stop: () => void } {
  const fields = new Set<Field>()
  const onInput = (e: Event) => {
    const t = e.target
    if (t instanceof HTMLTextAreaElement || (t instanceof HTMLInputElement && !HARMLESS.includes(t.type))) {
      for (const f of fields) if (!f.isConnected) fields.delete(f)
      fields.add(t)
    }
  }
  window.addEventListener('input', onInput, true)
  return { fields, stop: () => window.removeEventListener('input', onInput, true) }
}

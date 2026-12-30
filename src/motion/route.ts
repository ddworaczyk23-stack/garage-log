// Which way a page change should move. Pure, so it can be tested.

/** push = deeper, comes in from the right. pop = back, leaves to the right.
 *  melt = a sibling (another tab), old fades into new in place.
 *  open = Check, out of its round button in the tab bar. */
export type PageMove = 'push' | 'pop' | 'melt' | 'open'

/** How many steps a page sits below a tab. */
export function routeDepth(route: string): number {
  if (/^\/(service|milestone|import)\//.test(route)) return 2
  if (route.startsWith('/brief/')) return 3
  if (route === '/template' || route === '/reminders-debug') return 3
  if (route === '/debug') return 2
  if (/^\/(vehicle|check|documents)\//.test(route)) return 1
  if (/^\/(add-vehicle|costs|backup)$/.test(route)) return 1
  return 0
}

/** null = no page change to animate here (switching cars does its own). */
export function pageMove(from: string, to: string, viaTabBar: boolean): PageMove | null {
  if (from === to) return null
  if (from.startsWith('/vehicle/') && to.startsWith('/vehicle/')) return null
  if (viaTabBar) return to === '/check' && !from.startsWith('/check/') ? 'open' : 'melt'
  const step = routeDepth(to) - routeDepth(from)
  return step > 0 ? 'push' : step < 0 ? 'pop' : 'melt'
}

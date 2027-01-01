// Which way a page change should move. Pure, so it can be tested.

/** push = deeper, comes in from the right. pop = back, leaves to the right.
 *  melt = a sibling (another tab), old fades into new in place.
 *  open / close = Check, out of its round button and back into it. */
export type PageMove = 'push' | 'pop' | 'melt' | 'open' | 'close'

/** Check is its own screen: its own header, no tab bar, an X to leave. */
export const inCheck = (route: string): boolean => route === '/check' || route.startsWith('/check/')

/** How many steps a page sits below a tab. */
export function routeDepth(route: string): number {
  if (/^\/(service|milestone|import|catch-up)\//.test(route)) return 2
  if (route.startsWith('/brief/')) return 3
  if (route === '/template' || route === '/reminders-debug') return 3
  if (route === '/debug') return 2
  if (/^\/(vehicle|check|documents)\//.test(route)) return 1
  if (/^\/(add-vehicle|costs|backup|privacy|terms)$/.test(route)) return 1
  return 0
}

/** null = no page change to animate here (switching cars does its own). */
export function pageMove(from: string, to: string, viaTabBar: boolean, goingBack = false): PageMove | null {
  if (from === to) return null
  if (from.startsWith('/vehicle/') && to.startsWith('/vehicle/')) return null
  if (viaTabBar) return inCheck(to) && !inCheck(from) ? 'open' : 'melt'
  if (goingBack && inCheck(from) && !inCheck(to)) return 'close'
  const step = routeDepth(to) - routeDepth(from)
  return step > 0 ? 'push' : step < 0 ? 'pop' : 'melt'
}

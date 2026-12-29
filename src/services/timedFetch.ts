// A request on a weak signal can hang with no answer and no error, which left
// buttons on "Finding your car…" for good. Every network call goes through here so it
// fails after a while and the screen can offer another try.

export const NETWORK_TIMEOUT_MS = 15_000

/** fetch() that gives up. The limit covers reading the body too. */
export function timedFetch(url: string, init: RequestInit = {}, ms = NETWORK_TIMEOUT_MS): Promise<Response> {
  const controller = new AbortController()
  // Not cleared when the headers arrive: the body can stall as well. Aborting
  // a request that already finished does nothing.
  setTimeout(() => controller.abort(new DOMException('Timed out', 'TimeoutError')), ms)
  return fetch(url, { ...init, signal: controller.signal })
}

/** The same limit for browser steps that take no signal. */
export function withTimeout<T>(work: Promise<T>, message: string, ms = NETWORK_TIMEOUT_MS): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms)
    work.then(resolve, reject).finally(() => clearTimeout(timer))
  })
}

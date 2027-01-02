// The text behind "Copy error details": enough to find a bug, and nothing that
// says whose car it is. Addresses hold car and entry ids, so those are cut out.

const MAX_MESSAGE = 300
const MAX_STACK_LINES = 12

const withoutIds = (text: string) =>
  text.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '…')

/** Just "/vehicle/…": the screen, without what was open on it. */
function screenOf(hash: string): string {
  const [first = '', ...rest] = hash.replace(/^#?\/?/, '').split(/[/?]/)
  return `/${first}${rest.some(Boolean) ? '/…' : ''}`
}

export function errorDetails(error: unknown, at: { build: string; hash: string; agent: string; online: boolean; now: Date }): string {
  const known = error instanceof Error || (!!error && typeof error === 'object' && 'message' in error)
  const { name = 'Error', message = '', stack = '' } = known ? (error as Error) : { message: String(error) }
  const lines = [
    'Coast error details',
    `Build: ${at.build}`,
    `Screen: ${screenOf(at.hash)}`,
    `When: ${at.now.toISOString()}`,
    `Online: ${at.online ? 'yes' : 'no'}`,
    `Browser: ${at.agent}`,
    `Error: ${name}: ${withoutIds(message).slice(0, MAX_MESSAGE)}`,
  ]
  // Chrome starts the stack with the message again; only the places are wanted.
  const places = (stack ?? '').split('\n').filter((l) => /:\d+:\d+/.test(l)).slice(0, MAX_STACK_LINES)
  return [...lines, ...places.map((l) => `  ${withoutIds(l.trim())}`)].join('\n')
}

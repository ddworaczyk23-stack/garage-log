/** Which browser runs Coast here: the same phone can have it in two. Most of
 *  them also call themselves Chrome or Safari, so those come last. */
export function browserName(agent: string): string {
  const names: [string, string][] = [
    ['SamsungBrowser', 'Samsung Internet'], ['EdgA?', 'Edge'], ['OPR', 'Opera'], ['Firefox', 'Firefox'],
    ['CriOS', 'Chrome'], ['Chrome', 'Chrome'], ['Version', 'Safari'],
  ]
  for (const [pattern, name] of names) {
    const version = agent.match(new RegExp(`${pattern}/(\\d+)`))?.[1]
    if (version) return `${name} ${version}`
  }
  return 'Unknown browser'
}

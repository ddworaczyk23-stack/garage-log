// Which change is in which build of Coast.
//   npm run builds             the latest 15 on main
//   npm run builds -- 376      one build number
//   npm run builds -- 7592b88  an old commit-style name
// A build's number is how many commits main had when it was built (deploy.yml).
// Two quick merges can publish only the later one; it includes the earlier one.
import { execFileSync } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))

const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()

/** The build called `query` (a number or a commit id) in `list`, newest first.
 * `count(commit)` is slow, and only falls as the list gets older, so a number
 * is found by halving the list instead of counting every entry. */
export function find(list, query, count) {
  // Up to 6 digits is a build number; commit ids are given with 7 or more characters.
  if (!/^\d{1,6}$/.test(query)) {
    return /^[0-9a-f]{7,40}$/.test(query) ? list.find((b) => b.commit.startsWith(query)) : undefined
  }
  let lo = 0
  let hi = list.length - 1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    const n = count(list[mid].commit)
    if (n === Number(query)) return list[mid]
    if (n > Number(query)) lo = mid + 1
    else hi = mid - 1
  }
}

function main(query) {
  try {
    git('fetch', '--quiet', 'origin', 'main')
  } catch {
    console.log('(Could not reach GitHub, so the newest builds may be missing.)')
  }
  if (git('rev-parse', '--is-shallow-repository') === 'true') {
    throw new Error('This copy has only part of the history, so its numbers would be wrong. Run: git fetch --unshallow')
  }
  // First parents only: each is one push or merge to main, so one possible build.
  const list = git('log', '--first-parent', '--date=short', '--format=%H%x09%ad%x09%s', 'origin/main')
    .split('\n')
    .map((line) => {
      const [commit, date, ...title] = line.split('\t')
      return { commit, date, title: title.join(' ') }
    })
  const count = (commit) => Number(git('rev-list', '--count', commit))
  const show = (b) => console.log(`Build ${count(b.commit)}  ${b.date}  ${b.commit.slice(0, 7)}  ${b.title}`)
  if (!query) return list.slice(0, 15).forEach(show)
  const build = find(list, query, count)
  if (build) return show(build)
  throw new Error(`No build "${query}" on main.`)
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    main(process.argv[2])
  } catch (e) {
    console.error(e.message)
    process.exitCode = 1
  }
}

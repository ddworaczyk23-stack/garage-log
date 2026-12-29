// Coast's two Cloudflare Workers: see what is live, and deploy safely.
//   npm run worker                     what is live on both, and what is waiting
//   npm run worker -- deploy push      deploy worker/push (coast-push)
//   npm run worker -- deploy calendar  deploy worker/calendar-feed
// Going back to an earlier version: docs/worker-updates.md.
//
// Needs the Cloudflare login on this computer (`npx wrangler login`, once).
// Each deploy is labelled with its commit, which is how the status list knows
// what is live. A deploy refuses unless you are on main, with nothing
// uncommitted, level with GitHub, and with no database migration waiting.
import { execFileSync, spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))

export const WORKERS = {
  push: { name: 'coast-push', dir: 'worker/push', label: 'Notifications' },
  calendar: { name: 'coast-calendar-feed', dir: 'worker/calendar-feed', label: 'Calendar feed' },
}

/** The reasons a deploy must stop. Empty list = go. */
export function refusals({ branch, dirty, head, remoteHead }) {
  const out = []
  if (branch !== 'main') out.push(`You are on "${branch}", not main. Run: git checkout main`)
  if (dirty) out.push('There are uncommitted changes. Commit or stash them first.')
  if (!remoteHead) out.push('Could not reach GitHub to compare main. Check your connection.')
  else if (head !== remoteHead) out.push('main is not level with GitHub. Run: git pull (or push your commits).')
  return out
}

/** `wrangler d1 migrations list` output -> file names waiting, or null if it can't be read. */
export function pendingMigrations(output) {
  if (output.includes('No migrations to apply')) return []
  const names = output.match(/[\w.-]+\.sql/g)
  return names ? [...new Set(names)] : null
}

/** The JSON list in wrangler's output, ignoring any notice printed before it. */
export function parseList(output) {
  const start = output.search(/^\[/m)
  if (start < 0) throw new Error('Cloudflare sent no list')
  return JSON.parse(output.slice(start))
}

/** Deployments and versions -> what ran, newest first, each version once. */
export function history(deployments, versions) {
  const byId = new Map(versions.map((v) => [v.id, v]))
  const seen = new Set()
  const out = []
  for (const d of [...deployments].sort((a, b) => b.created_on.localeCompare(a.created_on))) {
    const id = [...d.versions].sort((a, b) => b.percentage - a.percentage)[0]?.version_id
    if (!id || seen.has(id)) continue
    seen.add(id)
    const notes = byId.get(id)?.annotations ?? {}
    const tag = notes['workers/tag'] ?? ''
    out.push({
      id,
      at: d.created_on,
      commit: /^[0-9a-f]{7,40}$/.test(tag) ? tag : null,
      title: notes['workers/message'] ?? '',
    })
  }
  return out
}

const when = (iso) =>
  new Date(iso).toLocaleString('en-US', {
    month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York',
  })

const describe = (v) =>
  `${when(v.at)}  ${v.commit ? `${v.commit.slice(0, 7)}  ${v.title}` : 'commit unknown (not deployed with this command)'}`

/** `waiting`: commits on main that the live version lacks, or null if that can't be told. */
export function statusText(worker, versions, waiting) {
  const out = [`${worker.label} (${worker.name})`]
  const [live, ...earlier] = versions
  if (!live) return [...out, '  Nothing is deployed.'].join('\n')
  out.push(`  Live now:  ${describe(live)}`, `             ${live.id}`)
  if (waiting === null) out.push('  Waiting:   cannot tell which commit is live')
  else if (!waiting.length) out.push('  Waiting:   nothing, this matches main')
  else out.push(`  Waiting:   ${waiting.length} on main, not live yet`, ...waiting.map((l) => `             ${l}`))
  if (earlier.length) {
    out.push('  Earlier:')
    for (const v of earlier.slice(0, 3)) out.push(`    ${describe(v)}`, `             ${v.id}`)
  }
  return out.join('\n')
}

// Both kept short because Cloudflare limits their length. `=` keeps a title
// that starts with a dash from being read as a flag.
export function deployArgs(commit, title) {
  return ['deploy', `--tag=${commit.slice(0, 12)}`, `--message=${title.slice(0, 100)}`]
}

const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()

async function wrangler(worker, args, { show = false } = {}) {
  let cmd = 'npx'
  let pre = []
  if (process.platform === 'win32') {
    // Windows can't start npx without a shell, and a shell would split the
    // commit title on its spaces. So run npx's own script with node.
    const script = join(dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npx-cli.js')
    if (!existsSync(script)) throw new Error(`npx was not found at ${script}`)
    cmd = process.execPath
    pre = [script]
  }
  const r = await new Promise((resolve, reject) => {
    const child = spawn(cmd, [...pre, '--yes', 'wrangler@4', ...args], {
      cwd: join(ROOT, worker.dir),
      stdio: show ? 'inherit' : ['ignore', 'pipe', 'pipe'],
    })
    let stdout = ''
    let stderr = ''
    child.stdout?.setEncoding('utf8').on('data', (d) => { stdout += d })
    child.stderr?.setEncoding('utf8').on('data', (d) => { stderr += d })
    child.on('error', reject)
    child.on('close', (status) => resolve({ status, stdout, stderr }))
  })
  if (r.status !== 0) {
    if (show) throw new Error('wrangler stopped with an error (above).')
    const output = (r.stderr + r.stdout).trim()
    if (output.includes('CLOUDFLARE_API_TOKEN')) throw new Error('  Not signed in to Cloudflare here. Run: npx wrangler login')
    throw new Error(output)
  }
  return r.stdout
}

function fetchMain() {
  try {
    git('fetch', '--quiet', 'origin', 'main')
    return git('rev-parse', 'origin/main')
  } catch {
    return '' // Never treat an old origin/main as current.
  }
}

const readDeployments = (worker) => wrangler(worker, ['deployments', 'list', '--json'])
const readVersions = (worker) => wrangler(worker, ['versions', 'list', '--json'])

async function printStatus(worker, remoteHead, reads = [readDeployments(worker), readVersions(worker)]) {
  const [deployments, uploads] = await Promise.all(reads)
  const versions = history(parseList(deployments), parseList(uploads))
  let waiting = null
  if (versions[0]?.commit && remoteHead) {
    try {
      waiting = git('log', '--oneline', `${versions[0].commit}..${remoteHead}`, '--', worker.dir).split('\n').filter(Boolean)
    } catch { /* that commit isn't in this copy of the repo */ }
  }
  console.log(`\n${statusText(worker, versions, waiting)}`)
  return versions
}

async function status() {
  console.log('Checking Cloudflare. The first run on a computer can take a few minutes.')
  const remoteHead = fetchMain()
  if (!remoteHead) console.log('(Could not reach GitHub, so "Waiting" is unknown.)')
  const workers = Object.values(WORKERS)
  // One call goes first, alone: it downloads wrangler and renews the login if
  // needed. Several at once could trip over each other doing that.
  const first = readDeployments(workers[0])
  await first.catch(() => {})
  const reads = workers.map((w, i) => [i === 0 ? first : readDeployments(w), readVersions(w)])
  reads.flat().forEach((r) => r.catch(() => {})) // each failure is reported below, with its worker
  for (const [i, worker] of workers.entries()) {
    try {
      await printStatus(worker, remoteHead, reads[i])
    } catch (e) {
      console.error(`\n${worker.label} (${worker.name})\n  Could not read it from Cloudflare:\n${e.message}`)
      process.exitCode = 1
    }
  }
  console.log('\nTo go back to an earlier version: docs/worker-updates.md')
}

async function deploy(worker, yes) {
  console.log('Checking that it is safe to deploy...')
  const remoteHead = fetchMain()
  const head = git('rev-parse', 'HEAD')
  const problems = refusals({
    branch: git('rev-parse', '--abbrev-ref', 'HEAD'),
    dirty: !!git('status', '--porcelain'),
    head,
    remoteHead,
  })
  if (problems.length) throw new Error(`Not deploying:\n- ${problems.join('\n- ')}`)

  const pending = pendingMigrations(await wrangler(worker, ['d1', 'migrations', 'list', worker.name, '--remote']))
  if (!pending) throw new Error('Not deploying: could not tell whether the database needs a migration.')
  if (pending.length) {
    throw new Error(`Not deploying: the database needs ${pending.join(', ')} first.\n`
      + `From ${worker.dir}, run: npx wrangler d1 migrations apply ${worker.name} --remote`)
  }

  await printStatus(worker, remoteHead)
  const title = git('log', '-1', '--format=%s')
  console.log(`\nAbout to deploy ${head.slice(0, 7)}: ${title}`)
  if (!yes) {
    const rl = createInterface({ input: process.stdin, output: process.stdout })
    const answer = await rl.question(`Make this live on ${worker.name}? Type "yes": `)
    rl.close()
    if (answer.trim().toLowerCase() !== 'yes') return console.log('Cancelled. Nothing changed.')
  }
  await wrangler(worker, deployArgs(head, title), { show: true })

  const [live] = await printStatus(worker, remoteHead)
  if (!live?.commit || !head.startsWith(live.commit)) {
    throw new Error('The deploy finished, but Cloudflare does not list it as live yet. Run "npm run worker" in a minute to check.')
  }
  console.log(`\nDone. ${head.slice(0, 7)} is live.`)
}

async function main([what = 'status', which, ...flags]) {
  if (what === 'status' && !which) return status()
  if (what === 'deploy' && Object.hasOwn(WORKERS, which ?? '') && flags.every((f) => f === '--yes')) {
    return deploy(WORKERS[which], flags.includes('--yes'))
  }
  console.error('Usage:\n  npm run worker\n  npm run worker -- deploy push\n  npm run worker -- deploy calendar')
  process.exitCode = 2
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main(process.argv.slice(2)).catch((e) => {
    console.error(`\n${e.message}`)
    process.exitCode = 1
  })
}

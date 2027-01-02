// A private copy of everything people have synced, kept on David's own computer.
//   npm run sync-backup               make a copy now
//   npm run sync-backup -- list       show the copies there are
//   npm run sync-backup -- install    make one by itself every month (Mac)
//   npm run sync-backup -- uninstall  stop that (the copies stay)
// Guide, including putting a copy back: docs/sync-backup.md
//
// The copies hold other people's records: never put one in this public repo or
// in a shared folder. Needs dexie-cloud.json and dexie-cloud.key beside
// package.json, and only reads from the sync service.
import { execFileSync, spawn } from 'node:child_process'
import { appendFileSync, chmodSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const COPIES = join(homedir(), 'Coast sync copies')
const LABEL = 'com.coast.sync-backup'
const AGENT = join(homedir(), 'Library', 'LaunchAgents', `${LABEL}.plist`)
/** The privacy policy says about six months (src/pages/Legal.tsx). */
export const KEEP_DAYS = 180
// Pinned: this tool is handed the admin key, so a new version waits for a look.
const DEXIE_CLOUD = 'dexie-cloud@3.0.7'
const TIMEOUT_MS = 10 * 60_000

const COPY = /^coast-sync-(\d{4}-\d{2}-\d{2})\.zip$/
export const copyName = (day) => `coast-sync-${day}.zip`
const today = (now = new Date()) =>
  [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-')

/** Copy files only, newest first. */
export const copiesIn = (names) => names.filter((n) => COPY.test(n)).sort().reverse()

/** Is this calendar month still without a copy? */
export const isDue = (names, day) => !copiesIn(names).some((n) => n.match(COPY)[1].slice(0, 7) === day.slice(0, 7))

/** Copies past KEEP_DAYS. The newest always stays, however old. */
export function expired(names, day) {
  const age = (n) => (Date.parse(day) - Date.parse(n.match(COPY)[1])) / 86_400_000
  return copiesIn(names).slice(1).filter((n) => age(n) > KEEP_DAYS)
}

/**
 * What the copy holds, or an error if it isn't whole. dexie-cloud says "done"
 * even when it could not fetch the photos, so their sizes are checked here.
 */
export function inspect(ndjson, blobBytes) {
  const tables = {}
  const files = new Map()
  const findFiles = (value) => {
    if (!value || typeof value !== 'object') return
    if (typeof value._bt === 'string' && typeof value.ref === 'string') files.set(value.ref, Number(value.size) || 0)
    else Object.values(value).forEach(findFiles)
  }
  for (const line of ndjson.split('\n')) {
    if (!line.trim()) continue
    let row
    try {
      row = JSON.parse(line)
    } catch {
      throw new Error('The copy is cut off part-way.')
    }
    if (row.type === 'error') throw new Error(`The sync service stopped part-way: ${row.message}`)
    if (row.table && row.data !== undefined) {
      tables[row.table] = (tables[row.table] ?? 0) + 1
      findFiles(row.data)
    }
  }
  if (!tables.vehicles) throw new Error('The copy has no cars in it.')
  const expected = [...files.values()].reduce((sum, n) => sum + n, 0)
  if (blobBytes < expected) throw new Error(`Photos or files are missing: ${blobBytes} of ${expected} bytes arrived.`)
  return { cars: tables.vehicles, visits: tables.events ?? 0, documents: tables.documents ?? 0 }
}

const escapeXml = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

// Node's folder can carry its version number (nvm), so an update would leave the
// job pointing at nothing, silently. This falls back to any node on the Mac, and
// says so when there is none.
const START = `for n in "$1" "$HOME"/.nvm/versions/node/*/bin/node /opt/homebrew/bin/node /usr/local/bin/node; do
  if [ -x "$n" ]; then PATH="$(dirname "$n"):/usr/bin:/bin:/usr/sbin:/sbin" exec "$n" "$2" auto "$3"; fi
done
osascript -e 'display notification "The monthly copy of the sync data needs Node, and it was not found." with title "Coast backup"'
exit 1`

/** Looks once a day and at sign-in, so a Mac that was off on the 1st still gets its copy. */
export function agentPlist({ node, script, repo, log }) {
  const args = ['/bin/sh', '-c', START, 'coast', node, script, repo].map((a) => `    <string>${escapeXml(a)}</string>`).join('\n')
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${LABEL}</string>
  <key>ProgramArguments</key>
  <array>
${args}
  </array>
  <key>StartCalendarInterval</key>
  <dict>
    <key>Hour</key>
    <integer>10</integer>
    <key>Minute</key>
    <integer>0</integer>
  </dict>
  <key>RunAtLoad</key>
  <true/>
  <key>StandardOutPath</key>
  <string>${escapeXml(log)}</string>
  <key>StandardErrorPath</key>
  <string>${escapeXml(log)}</string>
</dict>
</plist>
`
}

const names = () => (existsSync(COPIES) ? readdirSync(COPIES) : [])

function exportTo(file, repo) {
  for (const needed of ['dexie-cloud.json', 'dexie-cloud.key']) {
    if (!existsSync(join(repo, needed))) throw new Error(`${needed} is missing from ${repo}. Run this there: npx dexie-cloud connect https://zcrqdxpc7.dexie.cloud`)
  }
  return new Promise((done, fail) => {
    // No keyboard input: with a bad key the tool would wait for an emailed code.
    const child = spawn('npx', ['--yes', DEXIE_CLOUD, 'export', file], { cwd: repo, stdio: ['ignore', 'pipe', 'pipe'], timeout: TIMEOUT_MS })
    let said = ''
    child.stdout.on('data', (d) => { said += d })
    child.stderr.on('data', (d) => { said += d })
    child.on('error', fail)
    child.on('close', (code) => (code === 0 && existsSync(file) ? done() : fail(new Error(said.trim().slice(-600) || 'The export stopped.'))))
  })
}

const unzip = (...args) => execFileSync('unzip', args, { maxBuffer: 1024 ** 3, stdio: ['ignore', 'pipe', 'pipe'] })

function read(file) {
  unzip('-tq', file)
  const blobs = unzip('-Z1', file).toString().split('\n').includes('blobs.dcbl') ? unzip('-p', file, 'blobs.dcbl').length : 0
  return inspect(unzip('-p', file, 'data.ndjson').toString('utf8'), blobs)
}

async function makeCopy(repo) {
  mkdirSync(COPIES, { recursive: true })
  chmodSync(COPIES, 0o700)
  const day = today()
  const partial = join(COPIES, '.partial.zip')
  let held
  try {
    // Made before the tool writes to it, so nobody else can ever read it.
    writeFileSync(partial, '', { mode: 0o600 })
    await exportTo(partial, repo)
    held = read(partial)
    chmodSync(partial, 0o600)
    renameSync(partial, join(COPIES, copyName(day)))
  } finally {
    rmSync(partial, { force: true })
  }
  const size = (statSync(join(COPIES, copyName(day))).size / 1e6).toFixed(1)
  const line = `${day}: ${held.cars} cars, ${held.visits} visits, ${held.documents} documents, ${size} MB`
  appendFileSync(join(COPIES, 'log.txt'), `${line}\n`, { mode: 0o600 })
  console.log(`Copied and checked. ${line}`)
}

function removeExpired() {
  for (const old of expired(names(), today())) {
    rmSync(join(COPIES, old))
    console.log(`Removed ${old}: older than ${KEEP_DAYS} days.`)
  }
}

/** What the Mac runs each day. Says so on screen when it fails. */
async function auto(repo) {
  removeExpired()
  if (!isDue(names(), today())) return
  try {
    await makeCopy(repo)
  } catch (e) {
    const message = 'The monthly copy of the sync data failed. It tries again tomorrow.'
    try {
      execFileSync('osascript', ['-e', `display notification "${message}" with title "Coast backup"`])
    } catch { /* not a Mac, or notifications are off */ }
    throw e
  }
}

function install(repo) {
  if (process.platform !== 'darwin') throw new Error('The monthly copy is set up for a Mac only.')
  // Its own copy of this script: the repo may be on any branch that day.
  const home = join(homedir(), 'Library', 'Application Support', 'Coast sync backup')
  mkdirSync(home, { recursive: true })
  const script = join(home, 'sync-backup.mjs')
  copyFileSync(fileURLToPath(import.meta.url), script)
  const node = execFileSync('which', ['node'], { encoding: 'utf8' }).trim()
  mkdirSync(dirname(AGENT), { recursive: true })
  stop()
  writeFileSync(AGENT, agentPlist({ node, script, repo, log: join(home, 'last-run.log') }))
  execFileSync('launchctl', ['bootstrap', `gui/${process.getuid()}`, AGENT])
  console.log(`On. A copy is made once a month in ${COPIES}`)
}

function stop() {
  try {
    execFileSync('launchctl', ['bootout', `gui/${process.getuid()}/${LABEL}`], { stdio: 'ignore' })
  } catch { /* it was not on */ }
}

async function main([what = 'now', where]) {
  const repo = resolve(where ?? fileURLToPath(new URL('..', import.meta.url)))
  if (what === 'now') { await makeCopy(repo); return removeExpired() }
  if (what === 'auto') return auto(repo)
  if (what === 'install') return install(repo)
  if (what === 'uninstall') {
    stop()
    rmSync(AGENT, { force: true })
    return console.log(`Off. Your copies are still in ${COPIES}`)
  }
  if (what === 'list') return console.log(copiesIn(names()).join('\n') || 'No copies yet.')
  console.error('Usage:\n  npm run sync-backup\n  npm run sync-backup -- list\n  npm run sync-backup -- install\n  npm run sync-backup -- uninstall')
  process.exitCode = 2
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main(process.argv.slice(2)).catch((e) => {
    console.error(`${new Date().toISOString()} ${e.message}`)
    process.exitCode = 1
  })
}

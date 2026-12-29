import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { WORKERS, deployArgs, history, parseList, pendingMigrations, refusals, statusText } from '../scripts/worker.mjs'

const A = 'a'.repeat(40)
const B = 'b'.repeat(40)
const version = (id: string, tag?: string, message?: string) => ({
  id,
  annotations: { ...(tag && { 'workers/tag': tag }), ...(message && { 'workers/message': message }) },
})
const deployment = (id: string, created_on: string) => ({ created_on, versions: [{ version_id: id, percentage: 100 }] })

describe('worker names', () => {
  it('match each wrangler.toml', () => {
    for (const w of Object.values(WORKERS)) {
      const toml = readFileSync(new URL(`../${w.dir}/wrangler.toml`, import.meta.url), 'utf8')
      expect(toml).toContain(`\nname = "${w.name}"`)
      expect(toml).toContain(`database_name = "${w.name}"`)
    }
  })
})

describe('refusals', () => {
  const ok = { branch: 'main', dirty: false, head: A, remoteHead: A }
  it('lets a clean, level main through', () => expect(refusals(ok)).toEqual([]))
  it('stops each unsafe state', () => {
    expect(refusals({ ...ok, branch: 'feat/x' })[0]).toContain('not main')
    expect(refusals({ ...ok, dirty: true })[0]).toContain('uncommitted')
    expect(refusals({ ...ok, remoteHead: B })[0]).toContain('not level')
    expect(refusals({ ...ok, remoteHead: '' })[0]).toContain('Could not reach GitHub')
  })
})

describe('pendingMigrations', () => {
  it('reads none, some, and unreadable', () => {
    expect(pendingMigrations('✅ No migrations to apply!')).toEqual([])
    expect(pendingMigrations('Migrations to be applied:\n│ 0002_alerts.sql │\n│ 0003_x.sql │')).toEqual(['0002_alerts.sql', '0003_x.sql'])
    expect(pendingMigrations('something else')).toBeNull()
  })
})

describe('parseList', () => {
  it('ignores a coloured notice before the JSON', () => {
    expect(parseList('\u001b[33m[WARNING] proxy\n[\n  {"id": "x"}\n]\n')).toEqual([{ id: 'x' }])
  })
  it('throws when there is no list', () => expect(() => parseList('oops')).toThrow('no list'))
})

describe('history', () => {
  const versions = [version('v1'), version('v2', 'bbbbbbbbbbbb', 'Second'), version('v3', 'aaaaaaaaaaaa', 'Third')]
  it('puts the live version first and marks hand deploys as unknown', () => {
    const h = history([deployment('v1', '2026-12-01T00:00:00Z'), deployment('v2', '2026-12-02T00:00:00Z')], versions)
    expect(h.map((v) => [v.id, v.commit])).toEqual([['v2', 'bbbbbbbbbbbb'], ['v1', null]])
  })
  it('after going back, the older version is live and listed once', () => {
    const h = history(
      [deployment('v2', '2026-12-02T00:00:00Z'), deployment('v3', '2026-12-03T00:00:00Z'), deployment('v2', '2026-12-04T00:00:00Z')],
      versions,
    )
    expect(h.map((v) => v.id)).toEqual(['v2', 'v3'])
    expect(h[0].at).toBe('2026-12-04T00:00:00Z')
  })
})

describe('statusText', () => {
  const live = { id: 'v2', at: '2026-12-29T15:00:00Z', commit: 'bbbbbbbbbbbb', title: 'Second' }
  it('shows what is live in Eastern time, what is waiting, and earlier ids', () => {
    const text = statusText(WORKERS.push, [live, { ...live, id: 'v1', commit: null, title: '' }], ['abc1234 Fix'])
    expect(text).toMatch(/Live now: {2}Dec 29, 10:00\sAM {2}bbbbbbb {2}Second/)
    expect(text).toContain('1 on main, not live yet')
    expect(text).toContain('commit unknown')
    expect(text).toContain('v1')
  })
  it('never says "nothing waiting" when it cannot tell', () => {
    expect(statusText(WORKERS.push, [{ ...live, commit: null }], null)).toContain('cannot tell')
    expect(statusText(WORKERS.push, [live], [])).toContain('matches main')
    expect(statusText(WORKERS.push, [], null)).toContain('Nothing is deployed')
  })
})

describe('deployArgs', () => {
  it('labels the version with a short commit and title', () => {
    expect(deployArgs(A, '-x'.repeat(100))).toEqual(['deploy', '--tag=aaaaaaaaaaaa', `--message=${'-x'.repeat(50)}`])
  })
})

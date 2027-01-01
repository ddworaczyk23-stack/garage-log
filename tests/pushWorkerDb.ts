// Test helper: the push Worker's D1 store backed by Node's built-in SQLite,
// with the real migration applied, so tests run the actual SQL.
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { d1Store, type D1Like, type SubStore } from '../worker/push/src/index'
import { visitStore } from '../worker/push/src/visits'

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite')
const MIGRATIONS = ['0001_init.sql', '0002_alerts.sql', '0003_fair_sending.sql', '0004_visits.sql'].map((f) =>
  readFileSync(new URL(`../worker/push/migrations/${f}`, import.meta.url), 'utf8'),
)

export const pushStore = (): SubStore => d1Store(pushDb())
export const visits = () => visitStore(pushDb())

function pushDb(): D1Like {
  const db = new DatabaseSync(':memory:')
  for (const m of MIGRATIONS) db.exec(m)
  type Stmt = { bind(...v: unknown[]): Stmt; first<T>(): Promise<T | null>; all<T>(): Promise<{ results: T[] }>; run(): Promise<unknown>; exec(): unknown }
  const stmt = (sql: string, values: unknown[]): Stmt => ({
    bind: (...v: unknown[]) => stmt(sql, v),
    first: async <T,>() => ((db.prepare(sql).get(...(values as never[])) as T | undefined) ?? null),
    all: async <T,>() => ({ results: db.prepare(sql).all(...(values as never[])) as T[] }),
    run: async () => db.prepare(sql).run(...(values as never[])),
    exec: () => db.prepare(sql).run(...(values as never[])),
  })
  const d1: D1Like = {
    prepare: (sql) => stmt(sql, []),
    // Like D1's batch: one transaction, rolled back if any statement fails.
    async batch(statements) {
      db.exec('BEGIN')
      try {
        for (const st of statements) (st as unknown as Stmt).exec()
        db.exec('COMMIT')
      } catch (err) {
        db.exec('ROLLBACK')
        throw err
      }
    },
  }
  return d1
}

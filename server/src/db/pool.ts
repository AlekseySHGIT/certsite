import pg from 'pg'
import { readdir, readFile } from 'node:fs/promises'
import { readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

export function createPool(connectionString: string, max = 10) {
  const pool = new pg.Pool({ connectionString, max })
  pool.on('error', (err) => console.error('[pg] idle client error', err.message))
  return pool
}

const MIGRATIONS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'migrations')
/** number of migration files shipped with this build (API waits for all of them) */
export const EXPECTED_MIGRATIONS = readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql')).length

/** Minimal forward-only migration runner guarded by an advisory lock. */
export async function migrate(pool: pg.Pool, log: (m: string) => void = console.log) {
  const client = await pool.connect()
  try {
    await client.query('SELECT pg_advisory_lock(872341)')
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`)
    const done = new Set((await client.query<{ name: string }>('SELECT name FROM schema_migrations')).rows.map((r) => r.name))
    const files = (await readdir(MIGRATIONS_DIR)).filter((f) => f.endsWith('.sql')).sort()
    for (const f of files) {
      if (done.has(f)) continue
      const sql = await readFile(path.join(MIGRATIONS_DIR, f), 'utf8')
      await client.query('BEGIN')
      try {
        await client.query(sql)
        await client.query('INSERT INTO schema_migrations(name) VALUES ($1)', [f])
        await client.query('COMMIT')
        log(`[migrate] applied ${f}`)
      } catch (e) {
        await client.query('ROLLBACK')
        throw e
      }
    }
  } finally {
    await client.query('SELECT pg_advisory_unlock(872341)').catch(() => {})
    client.release()
  }
}

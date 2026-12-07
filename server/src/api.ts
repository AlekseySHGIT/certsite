import { config } from './config.js'
import { createPool, EXPECTED_MIGRATIONS } from './db/pool.js'
import { seedDemoUsers } from './db/seed.js'
import { buildServer } from './api/server.js'
import { createTemporalClient } from './temporal/client.js'

async function main() {
  const pool = createPool(config.databaseUrl)
  // the schema is owned and migrated by the worker; the API only waits for it
  await waitForSchema(pool)

  const temporal = await createTemporalClient()
  const app = await buildServer({ pool, temporal })

  const close = async () => {
    await app.close()
    await pool.end()
    await temporal.connection.close()
    process.exit(0)
  }
  process.on('SIGINT', close)
  process.on('SIGTERM', close)

  await app.listen({ port: config.port, host: config.host })

  if (config.seedDemo) {
    seedDemoUsers(pool, temporal).catch((e) => console.error('[seed] failed:', e.message))
  }
}

async function waitForSchema(pool: ReturnType<typeof createPool>) {
  for (let i = 1; ; i++) {
    try {
      const r = await pool.query("SELECT count(*)::int AS n FROM schema_migrations")
      if (r.rows[0].n >= EXPECTED_MIGRATIONS) return
    } catch { /* table not there yet */ }
    if (i >= 120) throw new Error('Database schema is not ready (is the worker running?)')
    if (i % 5 === 1) console.log('[api] waiting for the worker to migrate the database...')
    await new Promise((r) => setTimeout(r, 2000))
  }
}

main().catch((err) => {
  console.error('[api] fatal', err)
  process.exit(1)
})

import { config } from './config.js'
import { createPool, migrate } from './db/pool.js'

const pool = createPool(config.databaseUrl)
try {
  await migrate(pool)
} finally {
  await pool.end()
}

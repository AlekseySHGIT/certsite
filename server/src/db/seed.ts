import type { Pool } from 'pg'
import type { Client } from '@temporalio/client'
import { hashPassword } from '../auth/auth.js'
import { DEMO_USERS } from '../shared/demoUsers.js'
import { config } from '../config.js'

/**
 * Creates the demo accounts that are missing (password = e-mail).
 * Accounts are created by registerUserWorkflow — the API has no write access to `users`.
 * Workflow ids are deterministic, so a restart never creates duplicates.
 */
export async function seedDemoUsers(pool: Pool, temporal: Client, log: (m: string) => void = console.log) {
  const existing = new Set((await pool.query<{ email: string }>('SELECT email FROM users')).rows.map((r) => r.email))
  const missing = DEMO_USERS.filter((u) => !existing.has(u.email))
  if (!missing.length) return
  log(`[seed] creating ${missing.length} demo users through Temporal...`)
  const queue = [...missing]
  let created = 0
  const workers = Array.from({ length: 8 }, async () => {
    for (let u = queue.shift(); u; u = queue.shift()) {
      try {
      await temporal.workflow.execute('registerUserWorkflow', {
        taskQueue: config.temporal.taskQueue,
        workflowId: `seed-user-${u.email}`,
        workflowIdConflictPolicy: 'USE_EXISTING',
        workflowIdReusePolicy: 'ALLOW_DUPLICATE',
        args: [{ email: u.email, passwordHash: await hashPassword(u.email), name: u.name, role: u.role, profile: u.profile }]
      })
      created++
      } catch (e) {
        log(`[seed] ${u.email}: ${(e as Error).message}`)
      }
    }
  })
  await Promise.all(workers)
  log(`[seed] ${created} demo users created`)
}

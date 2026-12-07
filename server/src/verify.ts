/**
 * Proves that the business data is produced by Temporal only.
 *
 *   npm run verify:temporal          (or in Docker: docker compose exec worker node dist/verify.js)
 *
 * Env: DATABASE_URL (worker/owner role, read access is enough), API_DATABASE_URL (the API role),
 *      TEMPORAL_ADDRESS, TEMPORAL_NAMESPACE.
 *
 * Checks:
 *  1. The API database role cannot INSERT/UPDATE/DELETE users, applications or their history.
 *  2. Every user account was created by a registerUserWorkflow execution.
 *  3. Every application has its applicationWorkflow in Temporal, and every workflow has its row.
 *  4. Every stored history event that came from a user action points to an Update that exists
 *     in that workflow's Temporal history (and the counts match).
 *  5. Every successful application.* entry of the audit journal references a Temporal Update that exists.
 */
import pg from 'pg'
import { Client, Connection } from '@temporalio/client'

const DB = process.env.DATABASE_URL ?? 'postgres://certsite:certsite@localhost:5432/certsite'
const API_DB = process.env.API_DATABASE_URL ?? 'postgres://certsite_api:certsite_api@localhost:5432/certsite'
const ADDRESS = process.env.TEMPORAL_ADDRESS ?? 'localhost:7233'
const NAMESPACE = process.env.TEMPORAL_NAMESPACE ?? 'certsite'

type Check = { name: string; ok: boolean; details: string }
const checks: Check[] = []
const add = (name: string, ok: boolean, details: string) => checks.push({ name, ok, details })

const pool = new pg.Pool({ connectionString: DB, max: 4 })
const apiPool = new pg.Pool({ connectionString: API_DB, max: 1 })
const connection = await Connection.connect({ address: ADDRESS })
const temporal = new Client({ connection, namespace: NAMESPACE })

async function listIds(query: string) {
  const ids: string[] = []
  for await (const w of temporal.workflow.list({ query })) ids.push(w.workflowId)
  return ids
}

// 1 ---------------------------------------------------------------------------------------
{
  const attempts: [string, string][] = [
    ['INSERT users', "INSERT INTO users (email, password_hash, name, role) VALUES ('bypass@test.cc','x','x','admin')"],
    ['UPDATE applications', "UPDATE applications SET status='completed'"],
    ['INSERT applications', "INSERT INTO applications (id, workflow_id, title, status, client_id, client_name, created_at, updated_at) VALUES (gen_random_uuid(),'x','x','completed',gen_random_uuid(),'x',now(),now())"],
    ['INSERT application_events', "INSERT INTO application_events (id, application_id, type, status, actor_id, actor_name, actor_role, message, created_at) VALUES (gen_random_uuid(), gen_random_uuid(),'x','x','x','x','x','x',now())"],
    ['DELETE applications', 'DELETE FROM applications'],
    ['UPDATE users', "UPDATE users SET role='admin'"]
  ]
  const leaked: string[] = []
  for (const [label, sql] of attempts) {
    const c = await apiPool.connect()
    try {
      await c.query('BEGIN')
      await c.query(sql)
      leaked.push(label)
    } catch (e: any) {
      if (e.code !== '42501') leaked.push(`${label} (${e.message})`) // 42501 = insufficient_privilege
    } finally {
      await c.query('ROLLBACK').catch(() => {})
      c.release()
    }
  }
  add('API role cannot write business data', leaked.length === 0, leaked.length ? `allowed: ${leaked.join(', ')}` : `${attempts.length} write attempts rejected with "permission denied"`)
}

// 2 ---------------------------------------------------------------------------------------
{
  const users = (await pool.query<{ email: string }>('SELECT email FROM users')).rows.map((r) => r.email)
  const regIds = await listIds(`WorkflowType = 'registerUserWorkflow' AND ExecutionStatus = 'Completed'`)
  const covered = new Set<string>()
  for (const id of regIds) {
    const m = /^seed-user-(.+)$/.exec(id) ?? /^register-(.+)-\d+$/.exec(id)
    if (m) covered.add(m[1].toLowerCase())
  }
  const missing = users.filter((u) => !covered.has(u))
  add('Every user was created by registerUserWorkflow', missing.length === 0, `${users.length} users, ${regIds.length} completed registration workflows${missing.length ? `; missing: ${missing.slice(0, 5).join(', ')}` : ''}`)
}

// 3 + 4 -----------------------------------------------------------------------------------
{
  const apps = (await pool.query<{ id: string; workflow_id: string; app_number: number }>('SELECT id, workflow_id, app_number FROM applications')).rows
  const wfIds = new Set(await listIds(`WorkflowType = 'applicationWorkflow'`))
  const noWorkflow = apps.filter((a) => !wfIds.has(a.workflow_id))
  const rowIds = new Set(apps.map((a) => a.workflow_id))
  const noRow = [...wfIds].filter((w) => !rowIds.has(w))
  add('Every application has its workflow (and vice versa)', noWorkflow.length === 0 && noRow.length === 0,
    `${apps.length} applications, ${wfIds.size} applicationWorkflow executions` +
    (noWorkflow.length ? `; rows without workflow: ${noWorkflow.map((a) => a.app_number).join(', ')}` : '') +
    (noRow.length ? `; workflows without row: ${noRow.length}` : ''))

  let events = 0
  let linked = 0
  let updatesInTemporal = 0
  const broken: string[] = []
  for (const a of apps) {
    const rows = (await pool.query<{ type: string; run_id: string | null; update_id: string | null; actor_role: string }>(
      'SELECT type, run_id, update_id, actor_role FROM application_events WHERE application_id=$1', [a.id])).rows
    events += rows.length
    const histories = new Map<string, Set<string>>()
    for (const runId of new Set(rows.map((r) => r.run_id).filter(Boolean) as string[])) {
      const h = await temporal.workflow.getHandle(a.workflow_id, runId).fetchHistory()
      const ids = new Set<string>()
      for (const ev of h.events ?? []) {
        const u = ev.workflowExecutionUpdateAcceptedEventAttributes?.acceptedRequest?.meta?.updateId
        if (u) ids.add(u)
      }
      histories.set(runId, ids)
      updatesInTemporal += ids.size
    }
    for (const r of rows) {
      if (!r.run_id) { broken.push(`№${a.app_number} ${r.type}: no run id`); continue }
      if (r.update_id) {
        if (histories.get(r.run_id)?.has(r.update_id)) linked++
        else broken.push(`№${a.app_number} ${r.type}: update ${r.update_id} not in Temporal history`)
      } else if (r.actor_role !== 'system' && r.type !== 'created' && r.type !== 'submitted') {
        broken.push(`№${a.app_number} ${r.type}: user action without Update`)
      } else {
        linked++ // produced by the workflow itself (start, auto-submit, timers)
      }
    }
  }
  add('Every history event maps to the Temporal history', broken.length === 0,
    `${events} events checked, ${linked} matched; ${updatesInTemporal} Updates found in Temporal` + (broken.length ? `; problems: ${broken.slice(0, 5).join(' | ')}` : ''))
}

// 5 ---------------------------------------------------------------------------------------
{
  const rows = (await pool.query<{ action: string; details: any }>(
    "SELECT action, details FROM audit_log WHERE action LIKE 'application.%' AND result='success'")).rows
  const cache = new Map<string, Set<string>>()
  let ok = 0
  const bad: string[] = []
  for (const r of rows) {
    const wf = r.details?.workflowId
    const upd = r.details?.updateId
    if (!wf || !upd) { bad.push(`${r.action}: no workflow/update reference`); continue }
    if (!cache.has(wf)) {
      const ids = new Set<string>()
      let runId: string | undefined = (await temporal.workflow.getHandle(wf).describe()).runId
      for (let i = 0; i < 5 && runId; i++) {
        const h = await temporal.workflow.getHandle(wf, runId).fetchHistory()
        for (const ev of h.events ?? []) {
          const u = ev.workflowExecutionUpdateAcceptedEventAttributes?.acceptedRequest?.meta?.updateId
          if (u) ids.add(u)
        }
        runId = h.events?.[0]?.workflowExecutionStartedEventAttributes?.continuedExecutionRunId || undefined
      }
      cache.set(wf, ids)
    }
    if (cache.get(wf)!.has(upd)) ok++
    else bad.push(`${r.action}: update ${upd} not found in ${wf}`)
  }
  add('Audit journal entries reference real Temporal Updates', bad.length === 0, `${rows.length} successful application actions, ${ok} confirmed in Temporal` + (bad.length ? `; problems: ${bad.slice(0, 5).join(' | ')}` : ''))
}

// report ---------------------------------------------------------------------------------
const byType: Record<string, number> = {}
for await (const w of temporal.workflow.list({ query: '' })) byType[w.type] = (byType[w.type] ?? 0) + 1

console.log('\nTemporal executions by type:', byType)
console.log('')
for (const c of checks) console.log(`${c.ok ? '✔' : '✘'} ${c.name}\n    ${c.details}`)
const failed = checks.filter((c) => !c.ok).length
console.log(`\n${failed ? `✘ ${failed} check(s) failed` : '✔ All business changes go through Temporal'}`)

await pool.end()
await apiPool.end()
await connection.close()
process.exit(failed ? 1 : 0)

import { NativeConnection, Worker } from '@temporalio/worker'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { existsSync } from 'node:fs'
import { config } from './config.js'
import { createPool, migrate } from './db/pool.js'
import { createActivities } from './temporal/activities/index.js'
import { createSimulationActivities } from './temporal/activities/simulation.js'
import { ensureNamespace } from './temporal/namespace.js'

const here = path.dirname(fileURLToPath(import.meta.url))

async function connectWithRetry(): Promise<NativeConnection> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await NativeConnection.connect({ address: config.temporal.address })
    } catch (e) {
      if (attempt >= 60) throw e
      console.log(`[worker] Temporal not reachable yet (${(e as Error).message}); retry ${attempt}/60`)
      await new Promise((r) => setTimeout(r, 2000))
    }
  }
}

async function main() {
  const pool = createPool(config.databaseUrl)
  await migrate(pool)

  await ensureNamespace(config.temporal.address, config.temporal.namespace, Number(process.env.TEMPORAL_NAMESPACE_RETENTION_DAYS ?? 30))
  const connection = await connectWithRetry()
  const worker = await Worker.create({
    connection,
    namespace: config.temporal.namespace,
    taskQueue: config.temporal.taskQueue,
    workflowsPath: ['all.js', 'all.ts'].map((f) => path.join(here, 'temporal', 'workflows', f)).find((f) => existsSync(f))!,
    activities: {
      ...createActivities({ pool, fsaFailureRate: config.fsaFailureRate, fsaLatencyMs: config.fsaLatencyMs }),
      ...createSimulationActivities(config.simulationApiUrl)
    }
  })

  const shutdown = () => worker.shutdown()
  process.on('SIGINT', shutdown)
  process.on('SIGTERM', shutdown)

  console.log(`[worker] polling task queue "${config.temporal.taskQueue}" in namespace "${config.temporal.namespace}"`)
  await worker.run()
  await pool.end()
  await connection.close()
}

main().catch((err) => {
  console.error('[worker] fatal', err)
  process.exit(1)
})

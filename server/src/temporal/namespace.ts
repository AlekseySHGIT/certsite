import { Connection } from '@temporalio/client'
import Long from 'long'

/**
 * Makes sure the application namespace exists (idempotent).
 * Replaces the admin-tools "create namespace" container: the worker does it itself
 * over the regular gRPC API, retrying until the Temporal frontend is ready.
 */
export async function ensureNamespace(address: string, namespace: string, retentionDays = 30, log: (m: string) => void = console.log) {
  for (let attempt = 1; ; attempt++) {
    let connection: Connection | undefined
    try {
      connection = await Connection.connect({ address, connectTimeout: '5s' })
      try {
        await connection.workflowService.describeNamespace({ namespace })
        log(`[temporal] namespace "${namespace}" is ready`)
        return
      } catch (e: any) {
        if (e?.code !== 5 /* NOT_FOUND */) throw e
      }
      await connection.workflowService.registerNamespace({
        namespace,
        workflowExecutionRetentionPeriod: { seconds: Long.fromNumber(retentionDays * 24 * 3600) },
        description: 'Certification center applications'
      })
      log(`[temporal] namespace "${namespace}" created (retention ${retentionDays} days)`)
      // the new namespace becomes visible to all Temporal services after a short delay
      await new Promise((r) => setTimeout(r, 12_000))
      return
    } catch (e: any) {
      if (e?.code === 6 /* ALREADY_EXISTS */) return
      if (attempt >= 120) throw e
      log(`[temporal] waiting for Temporal at ${address} (${attempt}): ${e?.details ?? e?.message ?? e}`)
      await new Promise((r) => setTimeout(r, 3000))
    } finally {
      await connection?.close().catch(() => {})
    }
  }
}

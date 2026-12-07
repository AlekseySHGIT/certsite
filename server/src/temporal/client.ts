import { Client, Connection } from '@temporalio/client'
import { config } from '../config.js'

export async function createTemporalClient(): Promise<Client> {
  const connection = await Connection.connect({ address: config.temporal.address })
  return new Client({ connection, namespace: config.temporal.namespace })
}

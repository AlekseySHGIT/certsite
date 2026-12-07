import { defineQuery, defineUpdate } from '@temporalio/workflow'
import type { ApplicationState, Command, Role } from '../shared/domain.js'

export const TASK_QUEUE = 'certsite-applications'

export interface CreateApplicationInput {
  id: string
  actor: { id: string; name: string; role: Role; impersonatedBy?: { id: string; name: string } }
  /** the client the application belongs to (manager/admin may create on behalf of a client) */
  client: { id: string; name: string }
  data: Record<string, unknown>
  /** submit right after creation */
  submit?: boolean
  /** reminder delay for applications waiting for an expert, e.g. "24 hours" */
  expertReminderAfter?: string
}

export interface RegisterUserInput {
  email: string
  passwordHash: string
  name: string
  role: Role
  profile: Record<string, unknown>
}

export interface UpdateProfileInput {
  userId: string
  profile: Record<string, unknown>
  actor: { id: string; name: string; role: Role }
}

export interface PublicUser {
  id: string
  email: string
  name: string
  role: Role
  profile: Record<string, unknown>
}

export const getStateQuery = defineQuery<ApplicationState>('getState')
/** waits until the workflow has created its DB record, returns state */
export const createdUpdate = defineUpdate<ApplicationState>('created')
/** every business action on an application */
export const commandUpdate = defineUpdate<ApplicationState, [Command]>('command')

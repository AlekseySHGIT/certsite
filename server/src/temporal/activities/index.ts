import { ApplicationFailure, log, sleep } from '@temporalio/activity'
import type { Pool } from 'pg'
import type { ApplicationState, HistoryEvent } from '../../shared/domain.js'
import type { PublicUser, RegisterUserInput, UpdateProfileInput } from '../shared.js'

export interface ActivityDeps {
  pool: Pool
  /** probability (0..1) that the simulated FSA call fails transiently — shows Temporal retries */
  fsaFailureRate: number
  /** simulated FSA latency, ms */
  fsaLatencyMs: number
}

/**
 * Activities are the only place where the workflow touches the outside world
 * (database, external registries, notifications). All are idempotent so that
 * Temporal can retry them safely.
 */
export function createActivities(deps: ActivityDeps) {
  const { pool } = deps

  return {
    /** Inserts the application row (idempotent) and returns its human-readable number. */
    async createApplicationRecord(s: ApplicationState): Promise<{ appNumber: number }> {
      const r = await pool.query<{ app_number: number }>(
        `INSERT INTO applications (id, workflow_id, title, task_type, type_code, status, client_id, client_name, data, created_at, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$10)
         ON CONFLICT (id) DO UPDATE SET workflow_id = EXCLUDED.workflow_id
         RETURNING app_number`,
        [s.id, s.workflowId, s.title, s.taskType, s.typeCode, s.status, s.client.id, s.client.name, s.data, s.createdAt]
      )
      return { appNumber: r.rows[0].app_number }
    },

    /** Persists the read model (projection) of the workflow state + new history events. */
    async saveApplication(s: ApplicationState, newEvents: HistoryEvent[]): Promise<void> {
      const client = await pool.connect()
      try {
        await client.query('BEGIN')
        await client.query(
          `UPDATE applications SET
             title=$2, task_type=$3, type_code=$4, status=$5, client_id=$6, client_name=$7,
             manager_id=$8, manager_name=$9, expert_id=$10, expert_name=$11, amount=$12,
             invoice_number=$13, fsa_number=$14, certificate_number=$15, rejection_reason=$16,
             data=$17, updated_at=$18
           WHERE id=$1`,
          [
            s.id, s.title, s.taskType, s.typeCode, s.status, s.client.id, s.client.name,
            s.manager?.id ?? null, s.manager?.name ?? null, s.expert?.id ?? null, s.expert?.name ?? null,
            s.amount, s.invoiceNumber, s.fsaNumber, s.certificateNumber, s.rejectionReason, s.data, s.updatedAt
          ]
        )
        for (const e of newEvents) {
          await client.query(
            `INSERT INTO application_events (id, application_id, type, status, actor_id, actor_name, actor_role, message, created_at, run_id, update_id)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT (id) DO NOTHING`,
            [e.id, s.id, e.type, e.status, e.actor.id, e.actor.name, e.actor.role, e.message, e.at, e.runId ?? null, e.updateId ?? null]
          )
          // events produced by the workflow itself (timers, FSA, invoices) go to the audit journal too
          if (e.actor.id === 'system') {
            await client.query(
              `INSERT INTO audit_log (at, actor_id, actor_name, actor_role, action, target_type, target_id, target_label, message, details, source)
               SELECT $1,'system','Система (Temporal)','system',$2,'application',$3,$4,$5,$6,'workflow'
               WHERE NOT EXISTS (SELECT 1 FROM audit_log WHERE details->>'eventId' = $7)`,
              [e.at, `workflow.${e.type}`, s.id, s.appNumber ? `№${s.appNumber}` : s.title, e.message, { eventId: e.id, status: e.status, workflowId: s.workflowId, runId: e.runId ?? null, updateId: e.updateId ?? null }, e.id]
            )
          }
        }
        await client.query('COMMIT')
      } catch (err) {
        await client.query('ROLLBACK').catch(() => {})
        throw err
      } finally {
        client.release()
      }
    },

    /** Validates that the user exists and is an expert. */
    async findExpert(expertId: string): Promise<{ id: string; name: string }> {
      const r = await pool.query<{ id: string; name: string; role: string }>(
        'SELECT id, name, role FROM users WHERE id = $1',
        [expertId]
      )
      const u = r.rows[0]
      if (!u) throw ApplicationFailure.nonRetryable('Эксперт не найден', 'NotFound')
      if (u.role !== 'expert') throw ApplicationFailure.nonRetryable('Выбранный пользователь не является экспертом', 'Invalid')
      return { id: u.id, name: u.name }
    },

    /** Issues an invoice number (idempotent per application). */
    async issueInvoice(applicationId: string, appNumber: number, amount: number): Promise<{ invoiceNumber: string; amount: number }> {
      const existing = await pool.query<{ invoice_number: string | null }>(
        'SELECT invoice_number FROM applications WHERE id=$1',
        [applicationId]
      )
      if (existing.rows[0]?.invoice_number) return { invoiceNumber: existing.rows[0].invoice_number, amount }
      const seq = await pool.query<{ n: string }>("SELECT nextval('invoice_seq') AS n")
      const year = new Date().getFullYear()
      const invoiceNumber = `СЧ-${year}-${String(seq.rows[0].n).padStart(5, '0')}`
      await pool.query('UPDATE applications SET invoice_number=$2, amount=$3 WHERE id=$1', [applicationId, invoiceNumber, amount])
      log.info('Invoice issued', { applicationId, appNumber, invoiceNumber })
      return { invoiceNumber, amount }
    },

    /**
     * Simulated call to the external FSA (Росаккредитация) registry.
     * Fails transiently on purpose (FSA_FAILURE_RATE) so retries are visible in Temporal UI.
     */
    async registerInFsa(applicationId: string, appNumber: number): Promise<{ fsaNumber: string }> {
      await sleep(deps.fsaLatencyMs)
      if (Math.random() < deps.fsaFailureRate) {
        throw new Error('FSA registry temporarily unavailable (simulated)')
      }
      const existing = await pool.query<{ fsa_number: string | null }>('SELECT fsa_number FROM applications WHERE id=$1', [applicationId])
      if (existing.rows[0]?.fsa_number) return { fsaNumber: existing.rows[0].fsa_number }
      const fsaNumber = `ЕАЭС N RU Д-RU.РА01.В.${String(appNumber).padStart(5, '0')}/${String(new Date().getFullYear()).slice(2)}`
      await pool.query('UPDATE applications SET fsa_number=$2 WHERE id=$1', [applicationId, fsaNumber])
      return { fsaNumber }
    },

    /** Issues the EAC certificate number (idempotent). */
    async issueCertificate(applicationId: string, appNumber: number): Promise<{ certificateNumber: string }> {
      const existing = await pool.query<{ certificate_number: string | null }>('SELECT certificate_number FROM applications WHERE id=$1', [applicationId])
      if (existing.rows[0]?.certificate_number) return { certificateNumber: existing.rows[0].certificate_number }
      const seq = await pool.query<{ n: string }>("SELECT nextval('certificate_seq') AS n")
      const certificateNumber = `ЕАЭС RU С-RU.ПБ01.В.${String(seq.rows[0].n).padStart(5, '0')}/${String(new Date().getFullYear()).slice(2)}`
      await pool.query('UPDATE applications SET certificate_number=$2 WHERE id=$1', [applicationId, certificateNumber])
      log.info('Certificate issued', { applicationId, appNumber, certificateNumber })
      return { certificateNumber }
    },

    /** Stores an in-app notification (e-mail/SMS would be sent from here). */
    async notify(input: { applicationId: string; userId: string | null; role: string | null; message: string; eventId: string }): Promise<void> {
      await pool.query(
        `INSERT INTO notifications (id, application_id, user_id, role, message) VALUES ($1,$2,$3,$4,$5)
         ON CONFLICT (id) DO NOTHING`,
        [input.eventId, input.applicationId, input.userId, input.role, input.message]
      )
    },

    /** Creates a user account. Fails (non-retryable) if the e-mail is taken. */
    async createUser(input: RegisterUserInput): Promise<PublicUser> {
      try {
        const r = await pool.query<{ id: string }>(
          `INSERT INTO users (email, password_hash, name, role, profile) VALUES (lower($1),$2,$3,$4,$5) RETURNING id`,
          [input.email, input.passwordHash, input.name, input.role, input.profile]
        )
        return { id: r.rows[0].id, email: input.email.toLowerCase(), name: input.name, role: input.role, profile: input.profile }
      } catch (err: any) {
        if (err?.code === '23505') {
          // unique violation: may be our own earlier attempt (retry after a crash) — return it if the hash matches
          const r = await pool.query<{ id: string; password_hash: string; name: string; role: any; profile: any }>(
            'SELECT id, password_hash, name, role, profile FROM users WHERE email = lower($1)',
            [input.email]
          )
          const u = r.rows[0]
          if (u && u.password_hash === input.passwordHash) {
            return { id: u.id, email: input.email.toLowerCase(), name: u.name, role: u.role, profile: u.profile }
          }
          throw ApplicationFailure.nonRetryable('Пользователь с таким email уже зарегистрирован', 'EmailTaken')
        }
        throw err
      }
    },

    async updateUserProfile(input: UpdateProfileInput): Promise<PublicUser> {
      const name = typeof input.profile.name === 'string' && input.profile.name.trim() ? input.profile.name.trim() : null
      const { name: _n, email: _e, role: _r, id: _i, password: _p, ...profile } = input.profile as Record<string, unknown>
      const r = await pool.query<{ id: string; email: string; name: string; role: any; profile: any }>(
        `UPDATE users SET name = COALESCE($2, name), profile = profile || $3::jsonb, updated_at = now()
         WHERE id = $1 RETURNING id, email, name, role, profile`,
        [input.userId, name, JSON.stringify(profile)]
      )
      if (!r.rows[0]) throw ApplicationFailure.nonRetryable('Пользователь не найден', 'NotFound')
      return r.rows[0]
    }
  }
}

export type Activities = ReturnType<typeof createActivities>

import Fastify, { type FastifyReply, type FastifyRequest } from 'fastify'
import cors from '@fastify/cors'
import helmet from '@fastify/helmet'
import rateLimit from '@fastify/rate-limit'
import {
  WithStartWorkflowOperation,
  WorkflowNotFoundError,
  WorkflowUpdateFailedError,
  type Client
} from '@temporalio/client'
import { ApplicationFailure } from '@temporalio/common'
import { randomUUID } from 'node:crypto'
import type { Pool } from 'pg'
import { z } from 'zod'
import { ACTION_LABELS, Audit } from '../audit.js'
import {
  AuthError,
  RefreshTokens,
  actorFromClaims,
  hashPassword,
  signAccessToken,
  verifyAccessToken,
  verifyPassword,
  type AccessClaims,
  type UserRow
} from '../auth/auth.js'
import { config } from '../config.js'
import {
  STATUS_LABELS,
  TYPE_NAMES,
  allowedCommands,
  canCreate,
  canView,
  sanitizeData,
  type Actor,
  type ApplicationState,
  type Command,
  type Role
} from '../shared/domain.js'
import { commandUpdate, createdUpdate, getStateQuery, type CreateApplicationInput, type PublicUser } from '../temporal/shared.js'
import type { SimulationParams, SimulationState } from '../temporal/workflows/simulation.js'

declare module 'fastify' {
  interface FastifyRequest {
    claims?: AccessClaims
    actor?: Actor
  }
}

export interface ServerDeps {
  pool: Pool
  temporal: Client
}

class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message)
  }
}

const MSK = new Intl.DateTimeFormat('ru-RU', { timeZone: 'Europe/Moscow', day: '2-digit', month: '2-digit', year: 'numeric' })
const MSK_TIME = new Intl.DateTimeFormat('ru-RU', { timeZone: 'Europe/Moscow', hour: '2-digit', minute: '2-digit' })

const COMMAND_PATHS: Record<string, Command['type']> = {
  submit: 'submit',
  take: 'takeInWork',
  'assign-expert': 'assignExpert',
  'send-to-fsa': 'sendToFsa',
  approve: 'approve',
  reject: 'reject',
  'issue-certificate': 'issueCertificate'
}

/** Builds the domain view of a DB row (used for permission checks and allowed actions). */
function stateFromRow(row: any): ApplicationState {
  return {
    id: row.id,
    workflowId: row.workflow_id,
    appNumber: row.app_number,
    status: row.status,
    title: row.title,
    taskType: row.task_type,
    typeCode: row.type_code,
    data: row.data ?? {},
    client: { id: row.client_id, name: row.client_name },
    manager: row.manager_id ? { id: row.manager_id, name: row.manager_name } : null,
    expert: row.expert_id ? { id: row.expert_id, name: row.expert_name } : null,
    amount: row.amount != null ? Number(row.amount) : null,
    invoiceNumber: row.invoice_number,
    fsaNumber: row.fsa_number,
    certificateNumber: row.certificate_number,
    rejectionReason: row.rejection_reason,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
    history: []
  }
}

/** DTO shaped like the frontend's existing application objects. */
function toDto(s: ApplicationState, actor: Actor) {
  const created = new Date(s.createdAt)
  return {
    ...s.data,
    id: s.id,
    uuid: s.id,
    appNumber: s.appNumber,
    workflowId: s.workflowId,
    title: s.title,
    type: s.typeCode,
    typeName: TYPE_NAMES[s.typeCode] ?? '',
    taskType: s.taskType,
    status: s.status,
    statusLabel: STATUS_LABELS[s.status],
    client: s.client.name,
    clientId: s.client.id,
    applicant: (s.data.applicant as string) || s.client.name,
    manager: s.manager?.name ?? '',
    managerId: s.manager?.id ?? null,
    expert: s.expert?.name ?? 'Не закреплен',
    expertId: s.expert?.id ?? null,
    amount: s.amount,
    cost: s.amount,
    invoiceNumber: s.invoiceNumber,
    fsaNumber: s.fsaNumber,
    certificateNumber: s.certificateNumber,
    rejectionReason: s.rejectionReason,
    date: MSK.format(created),
    time: MSK_TIME.format(created),
    createdAt: s.createdAt,
    updatedAt: s.updatedAt,
    allowedActions: allowedCommands(s, actor),
    source: 'backend'
  }
}

function temporalErrorMessage(err: unknown): string | null {
  let e: any = err
  for (let i = 0; i < 6 && e; i++) {
    if (e instanceof ApplicationFailure && e.message) return e.message
    if (e?.name === 'ApplicationFailure' && e.message) return e.message
    e = e.cause
  }
  return null
}

/** Temporal UI deep links (admin only). */
export function temporalLinks(workflowId: string, runId?: string | null, eventId?: number | string | null) {
  const base = `${config.temporal.uiUrl}/namespaces/${encodeURIComponent(config.temporal.namespace)}/workflows/${encodeURIComponent(workflowId)}`
  if (!runId) return { workflow: base }
  const run = `${base}/${runId}`
  return { workflow: `${run}/history`, event: eventId ? `${run}/history/events/${eventId}` : `${run}/history` }
}

const isRealAdmin = (req: FastifyRequest) => req.actor?.role === 'admin' && !req.claims?.act

export async function buildServer(deps: ServerDeps) {
  const { pool, temporal } = deps
  const audit = new Audit(pool)
  const refresh = new RefreshTokens(pool)

  const app = Fastify({
    logger: { level: process.env.LOG_LEVEL ?? 'info', redact: ['req.headers.authorization', 'req.body.password', 'req.body.refreshToken'] },
    trustProxy: config.trustProxy,
    bodyLimit: 512 * 1024
  })

  // Chrome Private Network Access: allow a public site (e.g. Vercel) to call a backend on localhost
  app.addHook('onRequest', async (req, reply) => {
    if (req.headers['access-control-request-private-network'] === 'true') {
      reply.header('Access-Control-Allow-Private-Network', 'true')
    }
  })

  const originPatterns = config.corsOrigins.map((o) =>
    o.includes('*') ? new RegExp('^' + o.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]+') + '$') : o
  )
  await app.register(cors, {
    origin: (origin, cb) => {
      if (!origin) return cb(null, true) // same-origin / server-to-server
      const ok = originPatterns.some((p) => (typeof p === 'string' ? p === origin : p.test(origin)))
      cb(null, ok)
    },
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Simulation-Id'],
    maxAge: 600
  })
  await app.register(helmet, { contentSecurityPolicy: false, crossOriginResourcePolicy: { policy: 'cross-origin' } })
  // global limit: per authenticated user (valid JWT), otherwise per IP address
  await app.register(rateLimit, {
    max: 1200,
    timeWindow: '1 minute',
    keyGenerator: async (req) => {
      const h = req.headers.authorization
      if (h?.startsWith('Bearer ')) {
        try {
          return `user:${(await verifyAccessToken(h.slice(7))).sub}`
        } catch { /* invalid token: fall back to IP */ }
      }
      return `ip:${req.ip}`
    }
  })

  app.setErrorHandler((err: any, req, reply) => {
    if (err instanceof HttpError) return reply.status(err.status).send({ message: err.message })
    if (err instanceof AuthError) return reply.status(401).send({ message: err.message, code: err.code })
    if (err instanceof z.ZodError) {
      return reply.status(400).send({ message: 'Некорректные данные: ' + err.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') })
    }
    if (err instanceof WorkflowNotFoundError) return reply.status(404).send({ message: 'Процесс заявки не найден в Temporal' })
    if (err instanceof WorkflowUpdateFailedError) {
      return reply.status(409).send({ message: temporalErrorMessage(err) ?? 'Действие отклонено бизнес-правилами' })
    }
    const msg = temporalErrorMessage(err)
    if (msg) return reply.status(409).send({ message: msg })
    if (err.statusCode === 429) return reply.status(429).send({ message: 'Слишком много запросов, попробуйте позже' })
    if (err.validation) return reply.status(400).send({ message: err.message })
    req.log.error(err)
    return reply.status(500).send({ message: 'Внутренняя ошибка сервера' })
  })

  const meta = (req: FastifyRequest) => ({ ip: req.ip, userAgent: String(req.headers['user-agent'] ?? '') })
  const sourceOf = (req: FastifyRequest) => (req.headers['x-simulation-id'] ? 'simulation' as const : 'api' as const)

  // ---- auth guards ---------------------------------------------------------------
  const authenticate = async (req: FastifyRequest) => {
    const h = req.headers.authorization
    if (!h?.startsWith('Bearer ')) throw new HttpError(401, 'Требуется авторизация')
    try {
      req.claims = await verifyAccessToken(h.slice(7))
    } catch {
      throw new HttpError(401, 'Токен недействителен или истёк')
    }
    req.actor = actorFromClaims(req.claims)
  }
  const requireRoles = (...roles: Role[]) => async (req: FastifyRequest) => {
    await authenticate(req)
    if (!roles.includes(req.actor!.role)) throw new HttpError(403, 'Недостаточно прав')
  }

  const loadUser = async (id: string) =>
    (await pool.query<UserRow>('SELECT id, email, name, role, profile FROM users WHERE id=$1', [id])).rows[0]

  const publicUser = (u: UserRow): PublicUser => ({ id: u.id, email: u.email, name: u.name, role: u.role, profile: u.profile ?? {} })

  const userDto = (u: PublicUser) => ({ id: u.id, email: u.email, name: u.name, role: u.role, ...u.profile })

  async function issueSession(u: UserRow, req: FastifyRequest) {
    const access = await signAccessToken(u)
    const rt = await refresh.issue(u.id, meta(req))
    return { accessToken: access.token, expiresIn: access.expiresIn, refreshToken: rt.token, tokenType: 'Bearer', user: userDto(publicUser(u)) }
  }

  // ---- health ---------------------------------------------------------------------
  app.get('/api/health', async () => {
    const [db, tmp] = await Promise.allSettled([
      pool.query('SELECT 1'),
      temporal.workflowService.getSystemInfo({})
    ])
    return {
      status: db.status === 'fulfilled' && tmp.status === 'fulfilled' ? 'ok' : 'degraded',
      database: db.status === 'fulfilled' ? 'ok' : 'down',
      temporal: tmp.status === 'fulfilled' ? 'ok' : 'down',
      namespace: config.temporal.namespace,
      temporalUiUrl: config.temporal.uiUrl,
      version: '1.0.0'
    }
  })

  // ---- auth -----------------------------------------------------------------------
  const loginSchema = z.object({ email: z.string().trim().email().max(200), password: z.string().min(1).max(200) })

  // brute-force protection per account and address (a whole office behind one IP can still log in)
  const loginKey = (req: FastifyRequest) => `${req.ip}|${String((req.body as any)?.email ?? '').toLowerCase().slice(0, 200)}`
  app.post('/api/auth/login', { config: { rateLimit: { max: 20, timeWindow: '1 minute', keyGenerator: loginKey, hook: 'preHandler' } } }, async (req) => {
    const body = loginSchema.parse(req.body)
    const r = await pool.query<UserRow>('SELECT id, email, name, role, profile, password_hash FROM users WHERE email = lower($1)', [body.email])
    const u = r.rows[0]
    const ok = u ? await verifyPassword(u.password_hash!, body.password) : false
    if (!u || !ok) {
      await audit.write({ actor: u ? { id: u.id, name: u.name, role: u.role } : { id: '', name: body.email, role: 'guest' }, action: 'auth.login_failed', result: 'failure', message: 'Неверный email или пароль', details: { email: body.email }, ...meta(req), source: sourceOf(req) })
      throw new HttpError(401, 'Неверный email или пароль')
    }
    await audit.write({ actor: { id: u.id, name: u.name, role: u.role }, action: 'auth.login', message: `${u.name} вошёл в систему`, ...meta(req), source: sourceOf(req) })
    return issueSession(u, req)
  })

  app.post('/api/auth/refresh', { config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }, async (req) => {
    const { refreshToken } = z.object({ refreshToken: z.string().min(20).max(200) }).parse(req.body)
    try {
      const r = await refresh.rotate(refreshToken, meta(req))
      const u = await loadUser(r.userId)
      if (!u) throw new AuthError('Пользователь не найден', 'invalid')
      const access = await signAccessToken(u)
      return { accessToken: access.token, expiresIn: access.expiresIn, refreshToken: r.token, tokenType: 'Bearer', user: userDto(publicUser(u)) }
    } catch (e) {
      if (e instanceof AuthError) await audit.write({ action: 'auth.refresh_failed', result: 'failure', message: e.message, ...meta(req) })
      throw e
    }
  })

  app.post('/api/auth/logout', async (req) => {
    const body = z.object({ refreshToken: z.string().max(200).optional() }).parse(req.body ?? {})
    if (body.refreshToken) await refresh.revokeFamilyOf(body.refreshToken)
    let actor: Actor | null = null
    try {
      await authenticate(req)
      actor = req.actor!
    } catch { /* logout works with an expired access token too */ }
    await audit.write({ actor, action: 'auth.logout', message: actor ? `${actor.name} вышел из системы` : 'Выход', ...meta(req) })
    return { ok: true }
  })

  const registerSchema = z.object({
    email: z.string().trim().email().max(200),
    password: z.string().min(8, 'Пароль должен быть не короче 8 символов').max(200),
    name: z.string().trim().min(2).max(200),
    phone: z.string().max(50).optional(),
    inn: z.string().max(20).optional(),
    ogrn: z.string().max(20).optional(),
    bankDetails: z.string().max(2000).optional(),
    legalAddress: z.string().max(500).optional(),
    physicalAddress: z.string().max(500).optional(),
    contractNumber: z.string().max(100).optional(),
    contractDate: z.string().max(30).optional(),
    edsNumber: z.string().max(100).optional(),
    edsDate: z.string().max(30).optional()
  })

  app.post('/api/auth/register', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (req) => {
    const body = registerSchema.parse(req.body)
    const { email, password, name, ...profile } = body
    const passwordHash = await hashPassword(password)
    let user: PublicUser
    try {
      user = await temporal.workflow.execute('registerUserWorkflow', {
        taskQueue: config.temporal.taskQueue,
        workflowId: `register-${email.toLowerCase()}-${Date.now()}`,
        args: [{ email, passwordHash, name, role: 'client', profile: { companyName: name, ...profile } }]
      })
    } catch (e) {
      const msg = temporalErrorMessage(e)
      await audit.write({ actor: { id: '', name: email, role: 'guest' }, action: 'auth.register', result: 'failure', message: msg ?? 'Ошибка регистрации', ...meta(req) })
      if (msg) throw new HttpError(409, msg)
      throw e
    }
    await audit.write({ actor: { id: user.id, name: user.name, role: user.role }, action: 'auth.register', message: `Зарегистрирован клиент ${user.name}`, ...meta(req) })
    const u = await loadUser(user.id)
    return issueSession(u!, req)
  })

  app.get('/api/auth/me', { preHandler: authenticate }, async (req) => {
    const u = await loadUser(req.actor!.id)
    if (!u) throw new HttpError(404, 'Пользователь не найден')
    return { user: userDto(publicUser(u)), impersonatedBy: req.claims!.act ?? null }
  })

  // Admin "view as": short-lived access token for another user with an RFC 8693 `act` claim.
  app.post('/api/auth/impersonate', { preHandler: requireRoles('admin') }, async (req) => {
    if (req.claims!.act) throw new HttpError(403, 'Нельзя переключаться, уже находясь в режиме просмотра')
    const { userId, role } = z.object({ userId: z.string().uuid().optional(), role: z.enum(['client', 'manager', 'expert', 'admin']).optional() }).parse(req.body)
    let target: UserRow | undefined
    if (userId) target = await loadUser(userId)
    else if (role) target = (await pool.query<UserRow>('SELECT id, email, name, role, profile FROM users WHERE role=$1 ORDER BY created_at, email LIMIT 1', [role])).rows[0]
    if (!target) throw new HttpError(404, 'Пользователь не найден')
    const admin = req.actor!
    const access = await signAccessToken(target, { act: { sub: admin.id, name: admin.name }, ttl: config.jwt.impersonationTtlSeconds })
    await audit.write({ actor: admin, action: 'auth.impersonate', targetType: 'user', targetId: target.id, targetLabel: target.name, message: `${admin.name} смотрит систему глазами: ${target.name} (${target.role})`, ...meta(req) })
    return { accessToken: access.token, expiresIn: access.expiresIn, user: userDto(publicUser(target)), impersonatedBy: { id: admin.id, name: admin.name } }
  })

  app.post('/api/auth/impersonate/end', { preHandler: authenticate }, async (req) => {
    if (req.claims!.act) {
      await audit.write({ actor: { id: req.claims!.act.sub, name: req.claims!.act.name, role: 'admin' }, action: 'auth.impersonate_end', targetType: 'user', targetId: req.actor!.id, targetLabel: req.actor!.name, message: 'Возврат к своей учётной записи', ...meta(req) })
    }
    return { ok: true }
  })

  // ---- profile & users ----------------------------------------------------------------
  app.put('/api/profile', { preHandler: authenticate }, async (req) => {
    const body = z.record(z.string(), z.unknown()).parse(req.body)
    if (JSON.stringify(body).length > 20_000) throw new HttpError(400, 'Слишком большой профиль')
    const actor = req.actor!
    const user = await temporal.workflow.execute('updateProfileWorkflow', {
      taskQueue: config.temporal.taskQueue,
      workflowId: `profile-${actor.id}-${Date.now()}`,
      args: [{ userId: actor.id, profile: body, actor }]
    })
    await audit.write({ actor, action: 'profile.update', targetType: 'user', targetId: actor.id, targetLabel: actor.name, message: 'Профиль обновлён', ...meta(req) })
    return { user: userDto(user as PublicUser) }
  })

  app.get('/api/users', { preHandler: requireRoles('admin', 'manager') }, async (req) => {
    const { role } = z.object({ role: z.enum(['client', 'manager', 'expert', 'admin']).optional() }).parse(req.query)
    const r = await pool.query<UserRow>(
      `SELECT id, email, name, role, profile FROM users ${role ? 'WHERE role=$1' : ''}
       ORDER BY CASE role WHEN 'admin' THEN 0 WHEN 'manager' THEN 1 WHEN 'expert' THEN 2 ELSE 3 END, name`,
      role ? [role] : []
    )
    return r.rows.map((u) => userDto(publicUser(u)))
  })

  // ---- applications ---------------------------------------------------------------------
  async function loadRow(id: string) {
    if (!z.string().uuid().safeParse(id).success) throw new HttpError(404, 'Заявка не найдена')
    const r = await pool.query('SELECT * FROM applications WHERE id=$1', [id])
    if (!r.rows[0]) throw new HttpError(404, 'Заявка не найдена')
    return r.rows[0]
  }

  async function loadVisible(id: string, actor: Actor) {
    const row = await loadRow(id)
    const s = stateFromRow(row)
    if (!canView(s, actor)) throw new HttpError(404, 'Заявка не найдена')
    return s
  }

  app.get('/api/applications', { preHandler: authenticate }, async (req) => {
    const actor = req.actor!
    const q = z.object({ status: z.string().optional(), limit: z.coerce.number().min(1).max(500).default(300) }).parse(req.query)
    const where: string[] = []
    const params: unknown[] = []
    if (actor.role === 'client') {
      params.push(actor.id)
      where.push(`client_id = $${params.length}`)
    } else if (actor.role === 'expert') {
      params.push(actor.id)
      where.push(`(expert_id = $${params.length} OR (expert_id IS NULL AND status = 'in_progress'))`)
    }
    if (q.status) {
      params.push(q.status)
      where.push(`status = $${params.length}`)
    }
    params.push(q.limit)
    const r = await pool.query(
      `SELECT * FROM applications ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY created_at DESC LIMIT $${params.length}`,
      params
    )
    return r.rows.map((row) => toDto(stateFromRow(row), actor))
  })

  app.get('/api/applications/:id', { preHandler: authenticate }, async (req) => {
    const actor = req.actor!
    const s = await loadVisible((req.params as any).id, actor)
    const events = await pool.query(
      'SELECT id, type, status, actor_name, actor_role, message, created_at, run_id, update_id FROM application_events WHERE application_id=$1 ORDER BY created_at, id',
      [s.id]
    )
    let workflow: { id: string; status: string; runId?: string; temporalUrl?: string } = { id: s.workflowId, status: 'UNKNOWN' }
    try {
      const d = await temporal.workflow.getHandle(s.workflowId).describe()
      workflow = { id: s.workflowId, status: d.status.name, runId: d.runId }
    } catch { /* Temporal unavailable: the read model is still served */ }

    // Admin: resolve every event to the exact Temporal history event (Update accepted / workflow started)
    const admin = isRealAdmin(req)
    const eventIdByUpdate = new Map<string, number>()
    if (admin) {
      workflow.temporalUrl = temporalLinks(s.workflowId, workflow.runId).workflow
      const runs = new Set(events.rows.map((e) => e.run_id).filter(Boolean) as string[])
      for (const runId of runs) {
        try {
          const history = await temporal.workflow.getHandle(s.workflowId, runId).fetchHistory()
          for (const ev of history.events ?? []) {
            const upd = ev.workflowExecutionUpdateAcceptedEventAttributes?.acceptedRequest?.meta?.updateId
            if (upd) eventIdByUpdate.set(`${runId}:${upd}`, Number(ev.eventId))
          }
        } catch { /* history not available (e.g. past retention) */ }
      }
    }
    return {
      ...toDto(s, actor),
      history: events.rows.map((e) => {
        let temporalUrl: string | undefined
        if (admin && e.run_id) {
          const eventId = e.update_id ? eventIdByUpdate.get(`${e.run_id}:${e.update_id}`) : e.type === 'created' ? 1 : undefined
          temporalUrl = temporalLinks(s.workflowId, e.run_id, eventId).event
        }
        return {
          id: e.id, type: e.type, status: e.status, statusLabel: STATUS_LABELS[e.status as keyof typeof STATUS_LABELS] ?? e.status,
          actor: e.actor_name, actorRole: e.actor_role, message: e.message, at: e.created_at,
          ...(admin ? { runId: e.run_id, updateId: e.update_id, temporalUrl } : {})
        }
      }),
      workflow
    }
  })

  /** Live state straight from the workflow (Temporal query). */
  app.get('/api/applications/:id/live', { preHandler: authenticate }, async (req) => {
    const s = await loadVisible((req.params as any).id, req.actor!)
    const live = await temporal.workflow.getHandle(s.workflowId).query(getStateQuery)
    return toDto(live, req.actor!)
  })

  const createSchema = z.object({
    data: z.record(z.string(), z.unknown()),
    submit: z.boolean().optional(),
    clientId: z.string().uuid().optional()
  })

  app.post('/api/applications', { preHandler: authenticate }, async (req, reply) => {
    const actor = req.actor!
    const body = createSchema.parse(req.body)
    if (!canCreate(actor)) throw new HttpError(403, 'Эта роль не может создавать заявки')
    let client = { id: actor.id, name: actor.name }
    if (actor.role !== 'client' && body.clientId) {
      const c = await loadUser(body.clientId)
      if (!c || c.role !== 'client') throw new HttpError(400, 'Клиент не найден')
      client = { id: c.id, name: c.name }
    }
    const id = randomUUID()
    const workflowId = `application-${id}`
    const input: CreateApplicationInput = {
      id,
      actor,
      client,
      data: sanitizeData(body.data),
      submit: body.submit,
      expertReminderAfter: config.expertReminderAfter
    }
    try {
      const state = await temporal.workflow.executeUpdateWithStart(createdUpdate, {
        updateId: `create-${id}`,
        startWorkflowOperation: new WithStartWorkflowOperation('applicationWorkflow', {
          workflowId,
          taskQueue: config.temporal.taskQueue,
          args: [input],
          workflowIdConflictPolicy: 'FAIL'
        })
      })
      await audit.write({ actor, action: 'application.create', targetType: 'application', targetId: id, targetLabel: `№${state.appNumber}`, message: `Создана заявка №${state.appNumber}: ${state.title}${body.submit ? ' (сразу отправлена в работу)' : ''}`, details: { workflowId, status: state.status, updateId: `create-${id}` }, ...meta(req), source: sourceOf(req) })
      if (body.submit) {
        await audit.write({ actor, action: 'application.submit', targetType: 'application', targetId: id, targetLabel: `№${state.appNumber}`, message: `Заявка №${state.appNumber} отправлена в работу`, details: { workflowId, updateId: `create-${id}` }, ...meta(req), source: sourceOf(req) })
      }
      reply.status(201)
      return toDto(state, actor)
    } catch (e) {
      await audit.write({ actor, action: 'application.create', targetType: 'application', targetId: id, result: 'failure', message: temporalErrorMessage(e) ?? (e as Error).message, details: { workflowId }, ...meta(req), source: sourceOf(req) })
      throw e
    }
  })

  async function runCommand(req: FastifyRequest, id: string, cmd: Command) {
    const actor = req.actor!
    const s = await loadVisible(id, actor)
    const label = `№${s.appNumber}`
    try {
      const updateId = randomUUID()
      const state = await temporal.workflow.getHandle(s.workflowId).executeUpdate(commandUpdate, { args: [cmd], updateId })
      const extra =
        cmd.type === 'reject' ? `: ${cmd.reason}` :
        cmd.type === 'assignExpert' ? `: ${state.expert?.name}` :
        cmd.type === 'issueCertificate' ? `: ${state.certificateNumber}` : ''
      await audit.write({ actor, action: `application.${cmd.type}`, targetType: 'application', targetId: s.id, targetLabel: label, message: `${ACTION_LABELS[`application.${cmd.type}`] ?? cmd.type} заявки ${label}${extra}`, details: { status: state.status, workflowId: s.workflowId, updateId }, ...meta(req), source: sourceOf(req) })
      return toDto(state, actor)
    } catch (e) {
      await audit.write({ actor, action: `application.${cmd.type}`, targetType: 'application', targetId: s.id, targetLabel: label, result: 'failure', message: temporalErrorMessage(e) ?? (e as Error).message, details: { workflowId: s.workflowId }, ...meta(req), source: sourceOf(req) })
      throw e
    }
  }

  app.put('/api/applications/:id', { preHandler: authenticate }, async (req) => {
    const { data } = z.object({ data: z.record(z.string(), z.unknown()) }).parse(req.body)
    return runCommand(req, (req.params as any).id, { type: 'edit', actor: req.actor!, data: sanitizeData(data) })
  })

  app.post('/api/applications/:id/actions/:action', { preHandler: authenticate }, async (req) => {
    const { id, action } = req.params as { id: string; action: string }
    const type = COMMAND_PATHS[action]
    if (!type) throw new HttpError(404, 'Неизвестное действие')
    const body = (req.body ?? {}) as Record<string, unknown>
    const actor = req.actor!
    let cmd: Command
    switch (type) {
      case 'assignExpert': {
        const p = z.object({ expertId: z.string().uuid().optional(), expertEmail: z.string().email().optional() }).parse(body)
        let expertId = p.expertId
        if (!expertId && p.expertEmail) {
          expertId = (await pool.query<{ id: string }>('SELECT id FROM users WHERE email=lower($1)', [p.expertEmail])).rows[0]?.id
        }
        if (!expertId) throw new HttpError(400, 'Не выбран эксперт')
        cmd = { type, actor, expertId }
        break
      }
      case 'reject':
        cmd = { type, actor, reason: z.object({ reason: z.string().trim().min(3).max(1000) }).parse(body).reason }
        break
      case 'approve':
        cmd = { type, actor, comment: z.object({ comment: z.string().max(1000).optional() }).parse(body).comment }
        break
      default:
        cmd = { type, actor } as Command
    }
    return runCommand(req, id, cmd)
  })

  // ---- audit journal ("Запросы") ---------------------------------------------------------
  app.get('/api/audit', { preHandler: requireRoles('admin', 'manager') }, async (req) => {
    const q = z.object({
      limit: z.coerce.number().min(1).max(1000).default(300),
      afterId: z.coerce.number().optional(),
      action: z.string().max(100).optional(),
      result: z.enum(['success', 'failure']).optional(),
      source: z.enum(['api', 'workflow', 'simulation']).optional(),
      q: z.string().max(200).optional()
    }).parse(req.query)
    const where: string[] = []
    const params: unknown[] = []
    const add = (sql: string, v: unknown) => { params.push(v); where.push(sql.replace('?', `$${params.length}`)) }
    if (q.afterId) add('id > ?', q.afterId)
    if (q.action) add('action LIKE ?', q.action.replace(/\*/g, '%'))
    if (q.result) add('result = ?', q.result)
    if (q.source) add('source = ?', q.source)
    if (q.q) add("(actor_name ILIKE ? OR message ILIKE $X OR target_label ILIKE $X)".replace(/\$X/g, `$${params.length + 1}`), `%${q.q}%`)
    params.push(q.limit)
    const r = await pool.query(
      `SELECT * FROM audit_log ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY id DESC LIMIT $${params.length}`,
      params
    )
    const admin = isRealAdmin(req)
    return r.rows.map((e) => {
      const wf = e.details?.workflowId as string | undefined
      return {
        id: Number(e.id), at: e.at, actorId: e.actor_id, actor: e.actor_name, role: e.actor_role, impersonatedBy: e.impersonated_by,
        action: e.action, actionLabel: ACTION_LABELS[e.action] ?? e.action, targetType: e.target_type, targetId: e.target_id,
        target: e.target_label, result: e.result, message: e.message, ip: e.ip, source: e.source,
        ...(admin && wf ? { workflowId: wf, updateId: e.details?.updateId ?? null, temporalUrl: temporalLinks(wf, e.details?.runId).workflow } : {})
      }
    })
  })

  /** Admin: resolve an audit row's Update to its exact Temporal history event and redirect-friendly URL. */
  app.get('/api/temporal/link', { preHandler: requireRoles('admin') }, async (req) => {
    if (!isRealAdmin(req)) throw new HttpError(403, 'Недоступно в режиме просмотра под другой ролью')
    const q = z.object({ workflowId: z.string().min(1).max(300), updateId: z.string().max(200).optional() }).parse(req.query)
    const handle = temporal.workflow.getHandle(q.workflowId)
    const d = await handle.describe()
    let eventId: number | undefined
    if (q.updateId) {
      // the update may have happened in an earlier run (continue-as-new): walk the chain backwards
      let runId: string | undefined = d.runId
      for (let i = 0; i < 5 && runId && !eventId; i++) {
        const h: Awaited<ReturnType<typeof handle.fetchHistory>> = await temporal.workflow.getHandle(q.workflowId, runId).fetchHistory()
        for (const ev of h.events ?? []) {
          if (ev.workflowExecutionUpdateAcceptedEventAttributes?.acceptedRequest?.meta?.updateId === q.updateId) eventId = Number(ev.eventId)
        }
        if (!eventId) {
          const started: { continuedExecutionRunId?: string | null } | null | undefined = h.events?.[0]?.workflowExecutionStartedEventAttributes
          runId = started?.continuedExecutionRunId || undefined
          if (eventId === undefined && runId) continue
        } else {
          return { url: temporalLinks(q.workflowId, runId, eventId).event, eventId, runId }
        }
      }
    }
    return { url: temporalLinks(q.workflowId, d.runId).workflow, eventId: null, runId: d.runId }
  })

  // ---- portal simulation ---------------------------------------------------------------
  async function currentSimulation(): Promise<{ id: string; running: boolean } | null> {
    const it = temporal.workflow.list({ query: `WorkflowType = 'simulationWorkflow'`, pageSize: 5 })
    let latest: { id: string; running: boolean; start: number } | null = null
    for await (const w of it) {
      const start = w.startTime.getTime()
      if (!latest || start > latest.start) latest = { id: w.workflowId, running: w.status.name === 'RUNNING', start }
    }
    return latest
  }

  app.post('/api/simulation', { preHandler: requireRoles('admin', 'manager') }, async (req, reply) => {
    const body = z.object({
      participants: z.number().int().min(6).max(100).default(25),
      stepDelayMs: z.number().int().min(300).max(20000).default(2500),
      rejectRate: z.number().min(0).max(1).default(0.2)
    }).parse(req.body ?? {})
    const cur = await currentSimulation()
    if (cur?.running) throw new HttpError(409, 'Эмуляция уже запущена')
    const actor = req.actor!
    const params: SimulationParams = { ...body, requestedBy: { id: actor.id, name: actor.name } }
    const workflowId = `simulation-${Date.now()}`
    await temporal.workflow.start('simulationWorkflow', { taskQueue: config.temporal.taskQueue, workflowId, args: [params] })
    await audit.write({ actor, action: 'simulation.start', targetType: 'simulation', targetId: workflowId, message: `Запущена эмуляция: ${body.participants} пользователей`, details: { ...body, workflowId }, ...meta(req) })
    reply.status(201)
    return { id: workflowId }
  })

  app.get('/api/simulation/current', { preHandler: requireRoles('admin', 'manager') }, async () => {
    const cur = await currentSimulation()
    if (!cur) return { simulation: null }
    const state = await temporal.workflow.getHandle(cur.id).query<SimulationState>('getSimulation').catch(() => null)
    return { simulation: state ? { ...state, running: cur.running && state.status === 'running' } : null }
  })

  app.delete('/api/simulation/:id', { preHandler: requireRoles('admin', 'manager') }, async (req) => {
    const { id } = req.params as { id: string }
    if (!/^simulation-\d+$/.test(id)) throw new HttpError(404, 'Эмуляция не найдена')
    await temporal.workflow.getHandle(id).cancel()
    await audit.write({ actor: req.actor!, action: 'simulation.stop', targetType: 'simulation', targetId: id, message: 'Эмуляция остановлена', details: { workflowId: id }, ...meta(req) })
    return { ok: true }
  })

  app.get('/api', async () => ({ name: 'certsite-api', docs: '/api/health' }))

  return app
}

export const _internals = { stateFromRow, toDto, temporalErrorMessage }
export type { FastifyReply }

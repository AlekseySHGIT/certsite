import { ApplicationFailure, log } from '@temporalio/activity'

export interface SimActionInput {
  simulationId: string
  email: string
  action: 'login' | 'create' | 'edit' | 'command'
  applicationId?: string
  command?: string
  payload?: Record<string, unknown>
  data?: Record<string, unknown>
  submit?: boolean
}

export interface SimActionResult {
  ok: boolean
  message: string
  app?: { id: string; appNumber: number | null; status: string; expert: string | null }
}

/**
 * Simulated users talk to the real REST API (JWT, RBAC, audit) exactly like the browser does.
 * Access tokens are cached per user inside the worker process (never written to workflow history).
 */
export function createSimulationActivities(apiUrl: string) {
  const tokens = new Map<string, { token: string; exp: number }>()

  async function call(path: string, init: RequestInit & { token?: string; simulationId: string }) {
    const res = await fetch(`${apiUrl}${path}`, {
      ...init,
      headers: {
        'content-type': 'application/json',
        'x-simulation-id': init.simulationId,
        'user-agent': 'certsite-simulation/1.0',
        ...(init.token ? { authorization: `Bearer ${init.token}` } : {})
      }
    })
    const text = await res.text()
    let body: any = null
    try {
      body = text ? JSON.parse(text) : null
    } catch {
      body = { message: text }
    }
    return { status: res.status, body }
  }

  async function login(email: string, simulationId: string, force = false) {
    const cached = tokens.get(email)
    if (!force && cached && cached.exp > Date.now() + 30_000) return cached.token
    // demo accounts use e-mail as password (see seed)
    const r = await call('/auth/login', { method: 'POST', body: JSON.stringify({ email, password: email }), simulationId })
    if (r.status === 429 || r.status >= 500) throw new Error(`Вход ${email}: ${r.body?.message ?? r.status}`) // retried by Temporal
    if (r.status !== 200) throw ApplicationFailure.nonRetryable(`Вход ${email} не выполнен: ${r.body?.message ?? r.status}`)
    tokens.set(email, { token: r.body.accessToken, exp: Date.now() + r.body.expiresIn * 1000 })
    return r.body.accessToken as string
  }

  const toResult = (r: { status: number; body: any }, okMessage: string): SimActionResult => {
    if (r.status >= 500 || r.status === 429) throw new Error(`API ${r.status}: ${r.body?.message ?? ''}`) // retryable
    if (r.status >= 400) return { ok: false, message: r.body?.message ?? `Ошибка ${r.status}` }
    const a = r.body
    return { ok: true, message: okMessage, app: { id: a.id, appNumber: a.appNumber ?? null, status: a.status, expert: a.expert ?? null } }
  }

  return {
    async simAction(input: SimActionInput): Promise<SimActionResult> {
      const { simulationId, email } = input
      if (input.action === 'login') {
        await login(email, simulationId, true)
        return { ok: true, message: 'Вошёл в систему' }
      }
      let token = await login(email, simulationId)
      const run = async () => {
        switch (input.action) {
          case 'create':
            return toResult(
              await call('/applications', { method: 'POST', token, simulationId, body: JSON.stringify({ data: input.data, submit: input.submit }) }),
              input.submit ? 'Создал и отправил заявку' : 'Создал черновик заявки'
            )
          case 'edit':
            return toResult(
              await call(`/applications/${input.applicationId}`, { method: 'PUT', token, simulationId, body: JSON.stringify({ data: input.data }) }),
              'Исправил данные заявки'
            )
          case 'command':
            return toResult(
              await call(`/applications/${input.applicationId}/actions/${input.command}`, {
                method: 'POST', token, simulationId, body: JSON.stringify(input.payload ?? {})
              }),
              'OK'
            )
          default:
            throw ApplicationFailure.nonRetryable(`Unknown simulated action ${input.action}`)
        }
      }
      let r = await run()
      if (!r.ok && /токен|авториз|401/i.test(r.message)) {
        token = await login(email, simulationId, true)
        r = await run()
      }
      if (!r.ok) log.info('simulated action rejected by rules', { email, action: input.action, command: input.command, message: r.message })
      return r
    }
  }
}

export type SimulationActivities = ReturnType<typeof createSimulationActivities>

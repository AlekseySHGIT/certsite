import { CancellationScope, defineQuery, isCancellation, proxyActivities, setHandler, sleep, workflowInfo } from '@temporalio/workflow'
import type { SimulationActivities, SimActionInput, SimActionResult } from '../activities/simulation.js'
import { DEMO_USERS, SAMPLE_PRODUCTS, type DemoUser } from '../../shared/demoUsers.js'

export interface SimulationParams {
  /** how many virtual users take part (6..100) */
  participants: number
  /** base pause between steps of one user, ms */
  stepDelayMs: number
  /** share of applications an expert rejects first (0..1) */
  rejectRate: number
  requestedBy: { id: string; name: string }
}

export interface SimulationLogEntry {
  at: string
  user: string
  role: string
  action: string
  app: string | null
  ok: boolean
  message: string
}

export interface SimulationState {
  id: string
  status: 'running' | 'completed' | 'cancelled' | 'failed'
  startedAt: string
  finishedAt: string | null
  params: SimulationParams
  users: { name: string; email: string; role: string }[]
  stats: { logins: number; created: number; submitted: number; taken: number; sentToFsa: number; approved: number; rejected: number; completed: number; errors: number }
  applications: { id: string; appNumber: number | null; client: string; status: string }[]
  log: SimulationLogEntry[]
}

export const getSimulationQuery = defineQuery<SimulationState>('getSimulation')

const { simAction } = proxyActivities<SimulationActivities>({
  startToCloseTimeout: '2 minutes',
  retry: { initialInterval: '2 seconds', backoffCoefficient: 2, maximumInterval: '30 seconds', maximumAttempts: 8 }
})

const ACTION_TEXT: Record<string, string> = {
  login: 'Вход',
  create: 'Создание заявки',
  edit: 'Исправление заявки',
  submit: 'Отправка в работу',
  takeInWork: 'Взятие в работу',
  assignExpert: 'Назначение эксперта',
  sendToFsa: 'Отправка в FSA',
  approve: 'Утверждение',
  reject: 'Отклонение',
  issueCertificate: 'Выпуск сертификата'
}

const REJECT_REASONS = [
  'Не приложена выписка из ЕГРЮЛ',
  'Неверно указан код ТН ВЭД',
  'Нет протокола испытаний',
  'Не совпадает адрес производства'
]

/**
 * Emulates the portal: clients create applications, managers dispatch them,
 * experts take, approve or reject, managers send to FSA and issue certificates.
 * Every step is a real API call under the user's own JWT, so it appears in the
 * audit journal and drives the real application workflows.
 */
export async function simulationWorkflow(params: SimulationParams): Promise<SimulationState> {
  const participants = Math.max(6, Math.min(100, Math.round(params.participants || 25)))
  const expertsN = Math.max(1, Math.round((participants * 20) / 100))
  const managersN = Math.max(1, Math.round((participants * 12) / 100))
  const clientsN = Math.max(1, participants - expertsN - managersN)

  const pick = (role: string, n: number) => DEMO_USERS.filter((u) => u.role === role).slice(0, n)
  const clients = pick('client', clientsN)
  const experts = pick('expert', expertsN)
  const managers = pick('manager', managersN)

  const state: SimulationState = {
    id: workflowInfo().workflowId,
    status: 'running',
    startedAt: new Date().toISOString(),
    finishedAt: null,
    params: { ...params, participants },
    users: [...clients, ...managers, ...experts].map((u) => ({ name: u.name, email: u.email, role: u.role })),
    stats: { logins: 0, created: 0, submitted: 0, taken: 0, sentToFsa: 0, approved: 0, rejected: 0, completed: 0, errors: 0 },
    applications: [],
    log: []
  }
  setHandler(getSimulationQuery, () => state)

  const delay = () => sleep(Math.round(params.stepDelayMs * (0.6 + Math.random() * 0.9)))
  const rnd = <T>(arr: T[]) => arr[Math.floor(Math.random() * arr.length)]

  const loggedIn = new Set<string>()

  async function act(user: DemoUser, input: Omit<SimActionInput, 'simulationId' | 'email'>, label: string, appRef?: { appNumber: number | null }): Promise<SimActionResult> {
    if (!loggedIn.has(user.email)) {
      loggedIn.add(user.email)
      const r = await simAction({ simulationId: state.id, email: user.email, action: 'login' })
      state.stats.logins++
      push(user, 'login', null, r.ok, r.message)
      await delay()
    }
    const r = await simAction({ ...input, simulationId: state.id, email: user.email })
    const appNo = r.app?.appNumber ?? appRef?.appNumber ?? null
    push(user, label, appNo, r.ok, r.ok ? successText(label, r) : r.message)
    if (!r.ok) state.stats.errors++
    if (r.app) {
      const known = state.applications.find((a) => a.id === r.app!.id)
      if (known) known.status = r.app.status
      else state.applications.push({ id: r.app.id, appNumber: r.app.appNumber, client: '', status: r.app.status })
    }
    return r
  }

  const successText = (label: string, r: SimActionResult) => {
    switch (label) {
      case 'create': return r.app?.status === 'draft' ? 'Сохранил черновик' : 'Создал и отправил заявку'
      case 'takeInWork': return 'Взял заявку в работу'
      case 'assignExpert': return `Назначил эксперта ${r.app?.expert ?? ''}`.trim()
      case 'sendToFsa': return 'Отправил заявку в FSA'
      case 'approve': return 'Утвердил заявку'
      case 'reject': return 'Отклонил заявку'
      case 'edit': return 'Исправил замечания'
      case 'submit': return 'Повторно отправил в работу'
      case 'issueCertificate': return 'Выпустил сертификат'
      default: return r.message
    }
  }

  function push(user: DemoUser, action: string, app: number | null, ok: boolean, message: string) {
    state.log.push({ at: new Date().toISOString(), user: user.name, role: user.role, action: ACTION_TEXT[action] ?? action, app: app ? `№${app}` : null, ok, message })
    if (state.log.length > 400) state.log.splice(0, state.log.length - 400)
  }

  /** One application's journey from the client's idea to the certificate. */
  async function journey(client: DemoUser, index: number) {
    await sleep(index * Math.round(params.stepDelayMs / 2)) // users arrive one after another
    const product = SAMPLE_PRODUCTS[(index * 7 + clients.indexOf(client)) % SAMPLE_PRODUCTS.length]
    // where this application stops, to get a realistic mix of statuses on the board
    const roll = Math.random()
    const stopAt = roll < 0.08 ? 'draft' : roll < 0.16 ? 'submitted' : roll < 0.26 ? 'taken' : roll < 0.38 ? 'fsa' : roll < 0.5 ? 'approved' : 'completed'
    const willReject = Math.random() < params.rejectRate
    const expert = experts[index % experts.length]
    const manager = managers[index % managers.length]
    const p = client.profile as Record<string, string>

    const data = {
      title: product.title,
      taskType: product.taskType,
      applicant: client.name,
      inn: p.inn,
      ogrn: p.ogrn,
      legalAddress: p.legalAddress,
      actualAddress: p.physicalAddress,
      phone: p.phone,
      email: client.email,
      productName: product.productName,
      tnVedCode: product.tnVedCode,
      technicalRegulation: product.regulation,
      comments: 'Создано в режиме эмуляции'
    }

    const created = await act(client, { action: 'create', data, submit: stopAt !== 'draft' }, 'create')
    if (!created.ok || !created.app) return
    const app = created.app
    const entry = state.applications.find((a) => a.id === app.id)
    if (entry) entry.client = client.name
    state.stats.created++
    if (stopAt === 'draft') return
    state.stats.submitted++
    if (stopAt === 'submitted') return

    await delay()
    // a third of applications are dispatched by a manager, the rest are picked up by experts themselves
    const r1 = Math.random() < 0.33
      ? await act(manager, { action: 'command', applicationId: app.id, command: 'assign-expert', payload: { expertEmail: expert.email } }, 'assignExpert', app)
      : await act(expert, { action: 'command', applicationId: app.id, command: 'take' }, 'takeInWork', app)
    if (!r1.ok) return
    state.stats.taken++
    if (stopAt === 'taken') return

    await delay()
    if (willReject) {
      const rj = await act(expert, { action: 'command', applicationId: app.id, command: 'reject', payload: { reason: rnd(REJECT_REASONS) } }, 'reject', app)
      if (rj.ok) {
        state.stats.rejected++
        await delay()
        await act(client, { action: 'edit', applicationId: app.id, data: { comments: 'Замечания эксперта устранены' } }, 'edit', app)
        await delay()
        await act(client, { action: 'command', applicationId: app.id, command: 'submit' }, 'submit', app)
        await delay()
      }
    }

    const fsa = await act(manager, { action: 'command', applicationId: app.id, command: 'send-to-fsa' }, 'sendToFsa', app)
    if (fsa.ok) state.stats.sentToFsa++
    if (stopAt === 'fsa') return

    await delay()
    const ap = await act(expert, { action: 'command', applicationId: app.id, command: 'approve', payload: { comment: 'Замечаний нет' } }, 'approve', app)
    if (!ap.ok) return
    state.stats.approved++
    if (stopAt === 'approved') return

    await delay()
    const cert = await act(manager, { action: 'command', applicationId: app.id, command: 'issue-certificate' }, 'issueCertificate', app)
    if (cert.ok) state.stats.completed++
  }

  try {
    const journeys: Promise<void>[] = []
    let i = 0
    for (const c of clients) {
      journeys.push(journey(c, i++))
      if (Math.random() < 0.35) journeys.push(journey(c, i++)) // some clients file two applications
    }
    // one user's failure must not stop the others
    const results = await Promise.allSettled(journeys)
    const cancelled = results.find((r) => r.status === 'rejected' && isCancellation(r.reason))
    if (cancelled) throw (cancelled as PromiseRejectedResult).reason
    for (const r of results) {
      if (r.status === 'rejected') {
        state.stats.errors++
        state.log.push({ at: new Date().toISOString(), user: 'Система', role: 'system', action: 'Ошибка', app: null, ok: false, message: String(r.reason?.cause?.message ?? r.reason?.message ?? r.reason) })
      }
    }
    state.status = 'completed'
  } catch (err) {
    state.status = isCancellation(err) ? 'cancelled' : 'failed'
    if (!isCancellation(err)) throw err
  } finally {
    state.finishedAt = new Date().toISOString()
  }
  if (state.status === 'cancelled') {
    // let queries see the final state; nothing else to clean up
    await CancellationScope.nonCancellable(async () => {})
  }
  return state
}

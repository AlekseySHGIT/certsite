import { reactive } from 'vue'
import { appMode, isBackendMode } from '@/services/mode'
import { backendApi } from '@/services/backendApi'
import { DEMO_USERS, SAMPLE_PRODUCTS, baseRole } from '@/data/demoUsers'
import { useApplicationStore } from '@/stores/applicationStore'
import { useAuditStore } from '@/stores/auditStore'

// Portal emulation: virtual users log in, create applications, experts take and
// approve/reject them, managers send them to FSA and issue certificates.
// Backend mode: runs as a Temporal workflow (simulationWorkflow) that calls the real API.
// Demo mode: the same scenario runs in the browser.

export const simulation = reactive({
  state: null, // { id, status, stats, log[], users[], params, running }
  error: '',
  panelOpen: false,
  dialogOpen: false
})

export const openSimulationDialog = () => { simulation.dialogOpen = true }

let pollTimer = null
let demoCancel = false

const ACTION_TEXT = {
  login: 'Вход', create: 'Создание заявки', edit: 'Исправление заявки', submit: 'Отправка в работу',
  takeInWork: 'Взятие в работу', assignExpert: 'Назначение эксперта', sendToFsa: 'Отправка в FSA',
  approve: 'Утверждение', reject: 'Отклонение', issueCertificate: 'Выпуск сертификата'
}
const REJECT_REASONS = ['Не приложена выписка из ЕГРЮЛ', 'Неверно указан код ТН ВЭД', 'Нет протокола испытаний', 'Не совпадает адрес производства']

export const isRunning = () => !!simulation.state && simulation.state.status === 'running'

export async function startSimulation(params) {
  simulation.error = ''
  simulation.panelOpen = true
  if (isBackendMode()) {
    await backendApi.startSimulation(params)
    await pollBackend()
    startPolling()
    return
  }
  runDemoSimulation(params)
}

export async function stopSimulation() {
  if (!simulation.state) return
  if (isBackendMode()) {
    await backendApi.stopSimulation(simulation.state.id)
    await pollBackend()
  } else {
    demoCancel = true
  }
}

/** Restores the panel after a page reload (backend mode). */
export async function resumeSimulationIfAny() {
  if (!isBackendMode()) return
  try {
    const r = await backendApi.currentSimulation()
    if (r.simulation) {
      simulation.state = r.simulation
      if (r.simulation.status === 'running') {
        simulation.panelOpen = true
        startPolling()
      }
    }
  } catch { /* no rights or backend down */ }
}

function startPolling() {
  stopPolling()
  pollTimer = setInterval(pollBackend, 1500)
}
function stopPolling() {
  if (pollTimer) clearInterval(pollTimer)
  pollTimer = null
}

async function pollBackend() {
  try {
    const r = await backendApi.currentSimulation()
    simulation.state = r.simulation
    if (!r.simulation || r.simulation.status !== 'running') stopPolling()
    useApplicationStore().refresh().catch(() => {})
  } catch (e) {
    simulation.error = e.message
    stopPolling()
  }
}

// ------------------------------------------------------------------ demo engine
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function runDemoSimulation(params) {
  const store = useApplicationStore()
  const audit = useAuditStore()
  const participants = Math.max(6, Math.min(100, Math.round(params.participants || 25)))
  const expertsN = Math.max(1, Math.round((participants * 20) / 100))
  const managersN = Math.max(1, Math.round((participants * 12) / 100))
  const clientsN = Math.max(1, participants - expertsN - managersN)
  const pick = (role, n) => DEMO_USERS.filter((u) => baseRole(u.role) === role).slice(0, n)
  const clients = pick('client', clientsN)
  const experts = pick('expert', expertsN)
  const managers = pick('manager', managersN)
  const asActor = (u) => ({ id: u.id, name: u.name, role: baseRole(u.role) })

  demoCancel = false
  const state = reactive({
    id: `demo-simulation-${Date.now()}`,
    status: 'running',
    startedAt: new Date().toISOString(),
    finishedAt: null,
    params: { ...params, participants },
    users: [...clients, ...managers, ...experts].map((u) => ({ name: u.name, email: u.email, role: baseRole(u.role) })),
    stats: { logins: 0, created: 0, submitted: 0, taken: 0, sentToFsa: 0, approved: 0, rejected: 0, completed: 0, errors: 0 },
    applications: [],
    log: []
  })
  simulation.state = state
  audit.log({ actor: 'Эмуляция', role: 'system', action: 'simulation.start', message: `Запущена эмуляция: ${participants} пользователей`, source: 'simulation' })

  const delay = async () => {
    await sleep(Math.round(params.stepDelayMs * (0.6 + Math.random() * 0.9)))
    if (demoCancel) throw new Error('cancelled')
  }
  const push = (u, action, app, ok, message) => {
    state.log.push({ at: new Date().toISOString(), user: u.name, role: baseRole(u.role), action: ACTION_TEXT[action] || action, app: app ? `№${app}` : null, ok, message })
    if (state.log.length > 400) state.log.splice(0, state.log.length - 400)
  }
  const loggedIn = new Set()
  const ensureLogin = async (u) => {
    if (loggedIn.has(u.email)) return
    loggedIn.add(u.email)
    state.stats.logins++
    audit.log({ actorId: u.id, actor: u.name, role: baseRole(u.role), action: 'auth.login', message: `${u.name} вошёл в систему`, source: 'simulation' })
    push(u, 'login', null, true, 'Вошёл в систему')
    await delay()
  }
  const act = async (u, action, appId, payload, okText) => {
    await ensureLogin(u)
    try {
      const app = store.demoCommand(appId, action, asActor(u), payload, 'simulation')
      push(u, action, app.appNumber, true, okText)
      return app
    } catch (e) {
      state.stats.errors++
      push(u, action, store.getApplication(appId)?.appNumber, false, e.message)
      return null
    }
  }

  async function journey(client, index) {
    await sleep(index * Math.round(params.stepDelayMs / 2))
    if (demoCancel) throw new Error('cancelled')
    const product = SAMPLE_PRODUCTS[(index * 7 + clients.indexOf(client)) % SAMPLE_PRODUCTS.length]
    const roll = Math.random()
    const stopAt = roll < 0.08 ? 'draft' : roll < 0.16 ? 'submitted' : roll < 0.26 ? 'taken' : roll < 0.38 ? 'fsa' : roll < 0.5 ? 'approved' : 'completed'
    const willReject = Math.random() < params.rejectRate
    const expert = experts[index % experts.length]
    const manager = managers[index % managers.length]

    await ensureLogin(client)
    const app = store.demoCreate({
      title: product.title, taskType: product.taskType, applicant: client.name, inn: client.inn, ogrn: client.ogrn,
      legalAddress: client.legalAddress, actualAddress: client.physicalAddress, phone: client.phone, email: client.email,
      productName: product.productName, tnVedCode: product.tnVedCode, comments: 'Создано в режиме эмуляции'
    }, asActor(client), stopAt !== 'draft', 'simulation')
    state.stats.created++
    state.applications.push({ id: app.id, appNumber: app.appNumber, client: client.name, status: app.status })
    push(client, 'create', app.appNumber, true, stopAt === 'draft' ? 'Сохранил черновик' : 'Создал и отправил заявку')
    if (stopAt === 'draft') return
    state.stats.submitted++
    if (stopAt === 'submitted') return

    await delay()
    const took = Math.random() < 0.33
      ? await act(manager, 'assignExpert', app.id, { expertId: expert.id }, `Назначил эксперта ${expert.name}`)
      : await act(expert, 'takeInWork', app.id, {}, 'Взял заявку в работу')
    if (!took) return
    state.stats.taken++
    if (stopAt === 'taken') return

    await delay()
    if (willReject) {
      if (await act(expert, 'reject', app.id, { reason: REJECT_REASONS[Math.floor(Math.random() * REJECT_REASONS.length)] }, 'Отклонил заявку')) {
        state.stats.rejected++
        await delay()
        await act(client, 'edit', app.id, { data: { comments: 'Замечания эксперта устранены' } }, 'Исправил замечания')
        await delay()
        await act(client, 'submit', app.id, {}, 'Повторно отправил в работу')
        await delay()
      }
    }
    if (await act(manager, 'sendToFsa', app.id, {}, 'Отправил заявку в FSA')) state.stats.sentToFsa++
    if (stopAt === 'fsa') return
    await delay()
    if (!(await act(expert, 'approve', app.id, { comment: 'Замечаний нет' }, 'Утвердил заявку'))) return
    state.stats.approved++
    if (stopAt === 'approved') return
    await delay()
    if (await act(manager, 'issueCertificate', app.id, {}, 'Выпустил сертификат')) state.stats.completed++
  }

  try {
    const journeys = []
    let i = 0
    for (const c of clients) {
      journeys.push(journey(c, i++))
      if (Math.random() < 0.35) journeys.push(journey(c, i++))
    }
    const results = await Promise.allSettled(journeys)
    state.status = demoCancel || results.some((r) => r.status === 'rejected' && r.reason?.message === 'cancelled') ? 'cancelled' : 'completed'
  } finally {
    state.finishedAt = new Date().toISOString()
    for (const a of state.applications) a.status = store.getApplication(a.id)?.status || a.status
    if (state.status === 'cancelled') {
      audit.log({ actor: 'Эмуляция', role: 'system', action: 'simulation.stop', message: 'Эмуляция остановлена', source: 'simulation' })
    }
  }
}

export const simulationMode = () => appMode.mode

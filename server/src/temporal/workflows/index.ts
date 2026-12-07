import {
  ApplicationFailure,
  allHandlersFinished,
  condition,
  continueAsNew,
  currentUpdateInfo,
  log,
  proxyActivities,
  setHandler,
  uuid4,
  workflowInfo
} from '@temporalio/workflow'
import type { Activities } from '../activities/index.js'
import {
  BASE_PRICES,
  COMMAND_LABELS,
  RuleViolation,
  STATUS_LABELS,
  assertAllowed,
  sanitizeData,
  typeCodeFor,
  type ApplicationState,
  type Command,
  type HistoryEvent,
  type Status
} from '../../shared/domain.js'
import {
  commandUpdate,
  createdUpdate,
  getStateQuery,
  type CreateApplicationInput,
  type PublicUser,
  type RegisterUserInput,
  type UpdateProfileInput
} from '../shared.js'

const db = proxyActivities<Activities>({
  startToCloseTimeout: '30 seconds',
  retry: { initialInterval: '1 second', backoffCoefficient: 2, maximumInterval: '30 seconds', maximumAttempts: 10 }
})

// External registry: longer timeout, unlimited retries — the workflow simply waits until FSA answers.
const fsa = proxyActivities<Activities>({
  startToCloseTimeout: '1 minute',
  retry: { initialInterval: '2 seconds', backoffCoefficient: 2, maximumInterval: '1 minute' }
})

const MAX_HISTORY_IN_STATE = 200

/**
 * One workflow per application. It owns the application's state and lifecycle:
 * every change goes through the `command` update, is validated by the shared
 * domain rules, applied, persisted via activities and recorded in history.
 */
export async function applicationWorkflow(input: CreateApplicationInput, carried?: ApplicationState): Promise<ApplicationState> {
  const now = () => new Date().toISOString() // deterministic workflow time
  const data = sanitizeData(input.data)

  const state: ApplicationState = carried ?? {
    id: input.id,
    workflowId: workflowInfo().workflowId,
    appNumber: null,
    status: 'draft',
    title: String(data.title || 'Заявка на сертификацию'),
    taskType: String(data.taskType || ''),
    typeCode: typeCodeFor(data),
    data,
    client: input.client,
    manager: input.actor.role === 'manager' ? { id: input.actor.id, name: input.actor.name } : null,
    expert: null,
    amount: null,
    invoiceNumber: null,
    fsaNumber: null,
    certificateNumber: null,
    rejectionReason: null,
    createdAt: now(),
    updatedAt: now(),
    history: []
  }

  let initialized = carried != null
  /** creation (incl. optional auto-submit) finished and persisted */
  let ready = carried != null
  let busy = false
  let pending: HistoryEvent[] = []

  const record = (type: string, actor: HistoryEvent['actor'], message: string) => {
    const e: HistoryEvent = { id: uuid4(), at: now(), type, status: state.status, actor, message, runId: workflowInfo().runId, updateId: currentUpdateInfo()?.id ?? null }
    state.history.push(e)
    if (state.history.length > MAX_HISTORY_IN_STATE) state.history.splice(0, state.history.length - MAX_HISTORY_IN_STATE)
    pending.push(e)
    return e
  }

  const actorOf = (c: Command): HistoryEvent['actor'] => ({
    id: c.actor.id,
    name: c.actor.impersonatedBy ? `${c.actor.name} (через ${c.actor.impersonatedBy.name})` : c.actor.name,
    role: c.actor.role
  })

  const setStatus = (s: Status) => {
    state.status = s
    state.updatedAt = now()
  }

  const persist = async () => {
    const events = pending
    pending = []
    state.updatedAt = now()
    await db.saveApplication(state, events)
  }

  /** serialize handlers: one command at a time, never interleaved across awaits */
  const exclusive = async <T>(fn: () => Promise<T>): Promise<T> => {
    await condition(() => !busy && initialized)
    busy = true
    try {
      return await fn()
    } finally {
      busy = false
    }
  }

  setHandler(getStateQuery, () => state)

  setHandler(createdUpdate, async () => {
    await condition(() => ready)
    return state
  })

  setHandler(
    commandUpdate,
    async (cmd: Command) =>
      exclusive(async () => {
        // re-check against the state at execution time (validator ran earlier)
        try {
          assertAllowed(state, cmd)
        } catch (e) {
          if (e instanceof RuleViolation) throw ApplicationFailure.nonRetryable(e.message, 'RuleViolation')
          throw e
        }
        await apply(cmd)
        await persist()
        return state
      }),
    {
      validator: (cmd: Command) => {
        // rejects the update before it is written to history
        assertAllowed(state, cmd)
      }
    }
  )

  async function apply(cmd: Command) {
    const who = actorOf(cmd)
    switch (cmd.type) {
      case 'edit': {
        const clean = sanitizeData(cmd.data)
        state.data = { ...state.data, ...clean }
        if (typeof clean.title === 'string' && clean.title.trim()) state.title = clean.title.trim()
        if (clean.taskType) {
          state.taskType = String(clean.taskType)
          state.typeCode = typeCodeFor(state.data)
        }
        if (state.status === 'rejected' && cmd.actor.role === 'client') {
          setStatus('draft')
          record('edited', who, 'Данные исправлены, заявка возвращена в черновик')
        } else {
          record('edited', who, 'Данные заявки изменены')
        }
        return
      }
      case 'submit': {
        setStatus('in_progress')
        state.rejectionReason = null
        if (cmd.actor.role === 'manager' && !state.manager) state.manager = { id: cmd.actor.id, name: cmd.actor.name }
        record('submitted', who, 'Заявка отправлена в работу')
        if (!state.invoiceNumber) {
          const amount = BASE_PRICES[state.typeCode] ?? 1500
          const inv = await db.issueInvoice(state.id, state.appNumber ?? 0, amount)
          state.invoiceNumber = inv.invoiceNumber
          state.amount = inv.amount
          record('invoice', system, `Выставлен счёт ${inv.invoiceNumber} на ${inv.amount.toLocaleString('ru-RU')} ₽`)
        }
        await db.notify({ applicationId: state.id, userId: null, role: 'expert', message: `Новая заявка №${state.appNumber} ожидает эксперта`, eventId: uuid4() })
        return
      }
      case 'takeInWork': {
        state.expert = { id: cmd.actor.id, name: cmd.actor.name }
        record('expert_assigned', who, `Эксперт ${cmd.actor.name} взял заявку в работу`)
        return
      }
      case 'assignExpert': {
        const expert = await db.findExpert(cmd.expertId)
        state.expert = expert
        if (cmd.actor.role === 'manager' && !state.manager) state.manager = { id: cmd.actor.id, name: cmd.actor.name }
        record('expert_assigned', who, `Назначен эксперт: ${expert.name}`)
        await db.notify({ applicationId: state.id, userId: expert.id, role: null, message: `Вам назначена заявка №${state.appNumber}`, eventId: uuid4() })
        return
      }
      case 'sendToFsa': {
        setStatus('pending')
        if (cmd.actor.role === 'manager' && !state.manager) state.manager = { id: cmd.actor.id, name: cmd.actor.name }
        record('fsa_sent', who, 'Заявка отправлена на регистрацию в FSA')
        // persist the status first so the UI shows "На утверждении" while FSA is being called
        await persist()
        const { fsaNumber } = await fsa.registerInFsa(state.id, state.appNumber ?? 0)
        state.fsaNumber = fsaNumber
        record('fsa_registered', system, `FSA зарегистрировало заявку: ${fsaNumber}`)
        return
      }
      case 'approve': {
        setStatus('approved')
        record('approved', who, cmd.comment ? `Заявка утверждена: ${cmd.comment}` : 'Заявка утверждена')
        await db.notify({ applicationId: state.id, userId: state.client.id, role: null, message: `Заявка №${state.appNumber} утверждена`, eventId: uuid4() })
        return
      }
      case 'reject': {
        setStatus('rejected')
        state.rejectionReason = cmd.reason.trim()
        record('rejected', who, `Заявка отклонена: ${state.rejectionReason}`)
        await db.notify({ applicationId: state.id, userId: state.client.id, role: null, message: `Заявка №${state.appNumber} отклонена: ${state.rejectionReason}`, eventId: uuid4() })
        return
      }
      case 'issueCertificate': {
        const { certificateNumber } = await db.issueCertificate(state.id, state.appNumber ?? 0)
        state.certificateNumber = certificateNumber
        setStatus('completed')
        record('certificate', who, `Выпущен сертификат ${certificateNumber}`)
        await db.notify({ applicationId: state.id, userId: state.client.id, role: null, message: `Сертификат по заявке №${state.appNumber} готов`, eventId: uuid4() })
        return
      }
    }
  }

  const system: HistoryEvent['actor'] = { id: 'system', name: 'Система', role: 'system' }

  // ---- creation --------------------------------------------------------------
  if (!carried) {
    record('created', { id: input.actor.id, name: input.actor.impersonatedBy ? `${input.actor.name} (через ${input.actor.impersonatedBy.name})` : input.actor.name, role: input.actor.role }, 'Заявка создана')
    const { appNumber } = await db.createApplicationRecord(state)
    state.appNumber = appNumber
    await persist()
    initialized = true
    log.info('Application created', { id: state.id, appNumber })

    if (input.submit) {
      await exclusive(async () => {
        const cmd: Command = { type: 'submit', actor: input.actor }
        try {
          assertAllowed(state, cmd)
          await apply(cmd)
        } catch (e) {
          record('note', system, `Автоматическая отправка не выполнена: ${(e as Error).message}`)
        }
        await persist()
      })
    }
    ready = true
  }

  // ---- lifecycle loop: runs until the certificate is issued -------------------
  const reminderAfter = input.expertReminderAfter ?? '24 hours'
  let remindedForCurrentWait = false
  while (state.status !== 'completed') {
    if (workflowInfo().continueAsNewSuggested) {
      await condition(() => !busy && allHandlersFinished())
      await continueAsNew<typeof applicationWorkflow>(input, state)
    }
    const waitingForExpert = state.status === 'in_progress' && !state.expert
    const statusBefore = state.status
    const expertBefore = state.expert?.id
    const changed = await condition(
      () => state.status !== statusBefore || state.expert?.id !== expertBefore || workflowInfo().continueAsNewSuggested,
      waitingForExpert && !remindedForCurrentWait ? reminderAfter : undefined
    )
    if (!changed && waitingForExpert && !remindedForCurrentWait && !busy) {
      // durable timer fired: nobody took the application
      await exclusive(async () => {
        if (state.status === 'in_progress' && !state.expert) {
          record('reminder', system, `Напоминание: заявка ждёт эксперта больше ${reminderAfter.replace('hours', 'ч').replace('minutes', 'мин').replace('seconds', 'с')}`)
          await db.notify({ applicationId: state.id, userId: null, role: 'admin', message: `Заявка №${state.appNumber} без эксперта`, eventId: uuid4() })
          await persist()
        }
      })
      remindedForCurrentWait = true
    }
    if (changed) remindedForCurrentWait = false
  }

  await condition(allHandlersFinished)
  log.info('Application completed', { id: state.id, status: STATUS_LABELS[state.status], labels: Object.keys(COMMAND_LABELS).length })
  return state
}

/** Registration is business logic too: it runs as a short workflow. */
export async function registerUserWorkflow(input: RegisterUserInput): Promise<PublicUser> {
  return await db.createUser(input)
}

export async function updateProfileWorkflow(input: UpdateProfileInput): Promise<PublicUser> {
  return await db.updateUserProfile(input)
}

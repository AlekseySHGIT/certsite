/**
 * Pure domain model shared by the API and the Temporal workflow.
 * Must stay deterministic: no I/O, no Node APIs, no Date.now() here —
 * it is imported into the workflow sandbox.
 */

export const ROLES = ['client', 'manager', 'expert', 'admin'] as const
export type Role = (typeof ROLES)[number]

export const STATUSES = ['draft', 'in_progress', 'pending', 'approved', 'rejected', 'completed'] as const
export type Status = (typeof STATUSES)[number]

export const STATUS_LABELS: Record<Status, string> = {
  draft: 'Черновик',
  in_progress: 'В работе',
  pending: 'На утверждении',
  approved: 'Подтверждена',
  rejected: 'Отклонена',
  completed: 'Выполнена'
}

/** Form tab value (frontend) -> list type code (frontend) */
export const TASK_TYPE_CODES: Record<string, string> = {
  light: '1',
  heavy: '2',
  rejection: '3',
  manual: '4',
  passport: '5',
  safety: '6',
  specs: '7',
  tu: '7'
}

export const TYPE_NAMES: Record<string, string> = {
  '1': 'Легкая промышленность',
  '2': 'Тяжелая промышленность',
  '3': 'Отказное письмо',
  '4': 'Руководства по эксплуатации',
  '5': 'Паспорт продукции',
  '6': 'Обоснование безопасности',
  '7': 'ТУ',
  '8': 'Декларация соответствия',
  '9': 'Сертификация'
}

/** Base price per type code, RUB. Used when the invoice is issued. */
export const BASE_PRICES: Record<string, number> = {
  '1': 5100,
  '2': 7500,
  '3': 1200,
  '4': 1300,
  '5': 1100,
  '6': 1450,
  '7': 1200,
  '8': 1850,
  '9': 1120
}

export interface Actor {
  id: string
  name: string
  role: Role
  /** set when an admin is viewing the system as another user */
  impersonatedBy?: { id: string; name: string }
}

export interface HistoryEvent {
  id: string
  at: string // ISO timestamp (workflow time)
  type: string
  status: Status
  actor: { id: string; name: string; role: Role | 'system' }
  message: string
  /** Temporal run that produced the event */
  runId?: string
  /** Temporal Update that produced the event (links the event to the workflow history) */
  updateId?: string | null
}

export interface ApplicationState {
  id: string
  workflowId: string
  appNumber: number | null
  status: Status
  title: string
  taskType: string
  typeCode: string
  data: Record<string, unknown>
  client: { id: string; name: string }
  manager: { id: string; name: string } | null
  expert: { id: string; name: string } | null
  amount: number | null
  invoiceNumber: string | null
  fsaNumber: string | null
  certificateNumber: string | null
  rejectionReason: string | null
  createdAt: string
  updatedAt: string
  history: HistoryEvent[]
}

export type Command =
  | { type: 'edit'; actor: Actor; data: Record<string, unknown> }
  | { type: 'submit'; actor: Actor }
  | { type: 'takeInWork'; actor: Actor }
  | { type: 'assignExpert'; actor: Actor; expertId: string }
  | { type: 'sendToFsa'; actor: Actor }
  | { type: 'approve'; actor: Actor; comment?: string }
  | { type: 'reject'; actor: Actor; reason: string }
  | { type: 'issueCertificate'; actor: Actor }

export type CommandType = Command['type']

export const COMMAND_LABELS: Record<CommandType, string> = {
  edit: 'Изменение данных',
  submit: 'Отправка в работу',
  takeInWork: 'Взятие в работу',
  assignExpert: 'Назначение эксперта',
  sendToFsa: 'Отправка в FSA',
  approve: 'Утверждение',
  reject: 'Отклонение',
  issueCertificate: 'Выпуск сертификата'
}

export class RuleViolation extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'RuleViolation'
  }
}

const isOwner = (s: ApplicationState, a: Actor) => s.client.id === a.id

/**
 * The single source of truth for "who may do what, and when".
 * Throws RuleViolation with a user-facing (Russian) message when not allowed.
 */
export function assertAllowed(s: ApplicationState, cmd: Command): void {
  const a = cmd.actor
  const deny = (msg: string): never => {
    throw new RuleViolation(msg)
  }

  if (s.status === 'completed') deny('Заявка уже выполнена — изменения невозможны')

  switch (cmd.type) {
    case 'edit':
      if (a.role === 'client') {
        if (!isOwner(s, a)) deny('Можно редактировать только свои заявки')
        if (s.status !== 'draft' && s.status !== 'rejected') deny('Клиент может редактировать заявку только в статусе «Черновик» или «Отклонена»')
      } else if (a.role === 'expert') {
        if (s.expert?.id !== a.id) deny('Эксперт может редактировать только назначенные ему заявки')
      } else if (a.role !== 'manager' && a.role !== 'admin') deny('Недостаточно прав')
      if (!cmd.data || typeof cmd.data !== 'object') deny('Нет данных для сохранения')
      return

    case 'submit':
      if (a.role === 'client' && !isOwner(s, a)) deny('Можно отправлять только свои заявки')
      if (a.role === 'expert') deny('Эксперт не отправляет заявки в работу')
      if (s.status !== 'draft' && s.status !== 'rejected') deny(`Отправить в работу можно только черновик или отклонённую заявку (сейчас: «${STATUS_LABELS[s.status]}»)`)
      if (!String(s.title || '').trim()) deny('Укажите название заявки')
      return

    case 'takeInWork':
      if (a.role !== 'expert') deny('Взять заявку в работу может только эксперт')
      if (s.status !== 'in_progress') deny('Взять в работу можно только заявку в статусе «В работе»')
      if (s.expert && s.expert.id !== a.id) deny(`Заявка уже закреплена за экспертом ${s.expert.name}`)
      if (s.expert?.id === a.id) deny('Заявка уже закреплена за вами')
      return

    case 'assignExpert':
      if (a.role !== 'admin' && a.role !== 'manager') deny('Назначать экспертов может администратор или менеджер')
      if (s.status !== 'in_progress' && s.status !== 'pending') deny('Эксперта можно назначить только заявке в работе')
      if (!cmd.expertId) deny('Не выбран эксперт')
      return

    case 'sendToFsa':
      if (a.role !== 'admin' && a.role !== 'manager') deny('Отправлять в FSA может администратор или менеджер')
      if (s.status !== 'in_progress') deny('В FSA можно отправить только заявку в статусе «В работе»')
      if (!s.expert) deny('Сначала назначьте эксперта')
      return

    case 'approve':
      if (a.role === 'client') deny('Клиент не может утверждать заявки')
      if (a.role === 'expert' && s.expert?.id !== a.id) deny('Эксперт может утверждать только назначенные ему заявки')
      if (s.status !== 'in_progress' && s.status !== 'pending') deny('Утвердить можно заявку в статусе «В работе» или «На утверждении»')
      if (!s.expert) deny('Сначала назначьте эксперта')
      return

    case 'reject':
      if (a.role === 'client') deny('Клиент не может отклонять заявки')
      if (a.role === 'expert' && s.expert?.id !== a.id) deny('Эксперт может отклонять только назначенные ему заявки')
      if (s.status !== 'in_progress' && s.status !== 'pending') deny('Отклонить можно заявку в статусе «В работе» или «На утверждении»')
      if (!String(cmd.reason || '').trim()) deny('Укажите причину отклонения')
      return

    case 'issueCertificate':
      if (a.role === 'client') deny('Сертификат выпускает центр сертификации')
      if (s.status !== 'approved') deny('Сертификат можно выпустить только для подтверждённой заявки')
      return

    default:
      deny('Неизвестное действие')
  }
}

/** Which commands the actor can currently perform (for UI buttons). */
export function allowedCommands(s: ApplicationState, actor: Actor): CommandType[] {
  const probe: Record<CommandType, Command> = {
    edit: { type: 'edit', actor, data: {} },
    submit: { type: 'submit', actor },
    takeInWork: { type: 'takeInWork', actor },
    assignExpert: { type: 'assignExpert', actor, expertId: 'probe' },
    sendToFsa: { type: 'sendToFsa', actor },
    approve: { type: 'approve', actor },
    reject: { type: 'reject', actor, reason: 'probe' },
    issueCertificate: { type: 'issueCertificate', actor }
  }
  return (Object.keys(probe) as CommandType[]).filter((t) => {
    try {
      assertAllowed(s, probe[t])
      return true
    } catch {
      return false
    }
  })
}

/** Can this user see the application at all? */
export function canView(s: Pick<ApplicationState, 'client' | 'expert' | 'status'>, actor: Actor): boolean {
  switch (actor.role) {
    case 'admin':
    case 'manager':
      return true
    case 'client':
      return s.client.id === actor.id
    case 'expert':
      return s.expert?.id === actor.id || (!s.expert && s.status === 'in_progress')
    default:
      return false
  }
}

export function canCreate(actor: Actor): boolean {
  return actor.role === 'client' || actor.role === 'manager' || actor.role === 'admin'
}

/** Fields the client may not set through the form data blob. */
export const PROTECTED_DATA_KEYS = [
  'id', 'uuid', 'status', 'appNumber', 'workflowId', 'client', 'clientId', 'manager', 'managerId',
  'expert', 'expertId', 'amount', 'invoiceNumber', 'fsaNumber', 'certificateNumber', 'history',
  'createdAt', 'updatedAt', 'selected', 'allowedActions'
]

export function sanitizeData(data: Record<string, unknown> | undefined | null): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  if (!data || typeof data !== 'object') return out
  for (const [k, v] of Object.entries(data)) {
    if (PROTECTED_DATA_KEYS.includes(k)) continue
    if (typeof v === 'function') continue
    out[k] = v
  }
  return out
}

export function typeCodeFor(data: Record<string, unknown>): string {
  const taskType = String(data.taskType || data.type || '')
  if (TASK_TYPE_CODES[taskType]) return TASK_TYPE_CODES[taskType]
  if (TYPE_NAMES[taskType]) return taskType
  return '9'
}

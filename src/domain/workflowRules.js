// Business rules of the application lifecycle, used by the in-browser demo mode.
// This is a JS port of server/src/shared/domain.ts (the backend enforces the
// same rules inside the Temporal workflow). Keep both in sync.

export const STATUS_LABELS = {
  draft: 'Черновик',
  in_progress: 'В работе',
  pending: 'На утверждении',
  approved: 'Подтверждена',
  rejected: 'Отклонена',
  completed: 'Выполнена'
}

export const ACTIONS = {
  submit: { label: 'Отправить в работу', icon: 'mdi-send', color: 'primary', path: 'submit' },
  takeInWork: { label: 'Взять в работу', icon: 'mdi-account-check', color: 'primary', path: 'take' },
  assignExpert: { label: 'Назначить эксперта', icon: 'mdi-account-plus', color: 'info', path: 'assign-expert' },
  sendToFsa: { label: 'Отправить в FSA', icon: 'mdi-bank-transfer-out', color: 'info', path: 'send-to-fsa' },
  approve: { label: 'Утвердить', icon: 'mdi-check-decagram', color: 'success', path: 'approve' },
  reject: { label: 'Отклонить', icon: 'mdi-close-octagon', color: 'error', path: 'reject' },
  issueCertificate: { label: 'Выпустить сертификат', icon: 'mdi-certificate', color: 'success', path: 'issue-certificate' }
}

export const BASE_PRICES = { '1': 5100, '2': 7500, '3': 1200, '4': 1300, '5': 1100, '6': 1450, '7': 1200, '8': 1850, '9': 1120 }

export const TASK_TYPE_CODES = { light: '1', heavy: '2', rejection: '3', manual: '4', passport: '5', safety: '6', specs: '7', tu: '7' }

export class RuleViolation extends Error {}

/** Normalises a (demo) application object into the fields the rules need. */
export function toRuleState(app) {
  const expertId = app.expertId ?? null
  return {
    status: app.status || 'draft',
    clientId: app.clientId ?? null,
    expertId,
    expertName: expertId ? app.expert : null,
    title: app.title || ''
  }
}

const same = (a, b) => a != null && b != null && String(a) === String(b)

export function assertAllowed(s, action, actor, payload = {}) {
  const deny = (msg) => { throw new RuleViolation(msg) }
  const role = actor?.role
  const owner = same(s.clientId, actor?.id)

  if (!role || role === 'guest') deny('Требуется вход в систему')
  if (s.status === 'completed') deny('Заявка уже выполнена — изменения невозможны')

  switch (action) {
    case 'edit':
      if (role === 'client') {
        if (!owner) deny('Можно редактировать только свои заявки')
        if (s.status !== 'draft' && s.status !== 'rejected') deny('Клиент может редактировать заявку только в статусе «Черновик» или «Отклонена»')
      } else if (role === 'expert') {
        if (!same(s.expertId, actor.id)) deny('Эксперт может редактировать только назначенные ему заявки')
      }
      return
    case 'submit':
      if (role === 'client' && !owner) deny('Можно отправлять только свои заявки')
      if (role === 'expert') deny('Эксперт не отправляет заявки в работу')
      if (s.status !== 'draft' && s.status !== 'rejected') deny(`Отправить в работу можно только черновик или отклонённую заявку (сейчас: «${STATUS_LABELS[s.status]}»)`)
      if (!String(s.title).trim()) deny('Укажите название заявки')
      return
    case 'takeInWork':
      if (role !== 'expert') deny('Взять заявку в работу может только эксперт')
      if (s.status !== 'in_progress') deny('Взять в работу можно только заявку в статусе «В работе»')
      if (s.expertId && !same(s.expertId, actor.id)) deny(`Заявка уже закреплена за экспертом ${s.expertName}`)
      if (same(s.expertId, actor.id)) deny('Заявка уже закреплена за вами')
      return
    case 'assignExpert':
      if (role !== 'admin' && role !== 'manager') deny('Назначать экспертов может администратор или менеджер')
      if (s.status !== 'in_progress' && s.status !== 'pending') deny('Эксперта можно назначить только заявке в работе')
      if (payload.probe !== true && !payload.expertId) deny('Не выбран эксперт')
      return
    case 'sendToFsa':
      if (role !== 'admin' && role !== 'manager') deny('Отправлять в FSA может администратор или менеджер')
      if (s.status !== 'in_progress') deny('В FSA можно отправить только заявку в статусе «В работе»')
      if (!s.expertId) deny('Сначала назначьте эксперта')
      return
    case 'approve':
      if (role === 'client') deny('Клиент не может утверждать заявки')
      if (role === 'expert' && !same(s.expertId, actor.id)) deny('Эксперт может утверждать только назначенные ему заявки')
      if (s.status !== 'in_progress' && s.status !== 'pending') deny('Утвердить можно заявку в статусе «В работе» или «На утверждении»')
      if (!s.expertId) deny('Сначала назначьте эксперта')
      return
    case 'reject':
      if (role === 'client') deny('Клиент не может отклонять заявки')
      if (role === 'expert' && !same(s.expertId, actor.id)) deny('Эксперт может отклонять только назначенные ему заявки')
      if (s.status !== 'in_progress' && s.status !== 'pending') deny('Отклонить можно заявку в статусе «В работе» или «На утверждении»')
      if (payload.probe !== true && !String(payload.reason || '').trim()) deny('Укажите причину отклонения')
      return
    case 'issueCertificate':
      if (role === 'client') deny('Сертификат выпускает центр сертификации')
      if (s.status !== 'approved') deny('Сертификат можно выпустить только для подтверждённой заявки')
      return
    default:
      deny('Неизвестное действие')
  }
}

export function allowedActions(app, actor) {
  const s = toRuleState(app)
  return ['edit', ...Object.keys(ACTIONS)].filter((a) => {
    try {
      assertAllowed(s, a, actor, { probe: true })
      return true
    } catch {
      return false
    }
  })
}

export function canView(app, actor) {
  if (!actor) return false
  switch (actor.role) {
    case 'admin':
    case 'manager':
      return true
    case 'client':
      return same(app.clientId, actor.id)
    case 'expert':
      return same(app.expertId, actor.id) || (!app.expertId && app.status === 'in_progress')
    default:
      return false
  }
}

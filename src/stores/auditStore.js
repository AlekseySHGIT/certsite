import { defineStore } from 'pinia'

// Audit journal of the in-browser demo mode ("Запросы").
// In backend mode the journal lives in PostgreSQL and is read via /api/audit.
const KEY = 'certsite_demo_audit'
const MAX = 1500

export const AUDIT_ACTION_LABELS = {
  'auth.login': 'Вход в систему',
  'auth.login_failed': 'Неудачный вход',
  'auth.logout': 'Выход',
  'auth.register': 'Регистрация',
  'auth.impersonate': 'Просмотр под другой ролью',
  'auth.impersonate_end': 'Возврат из просмотра под ролью',
  'profile.update': 'Изменение профиля',
  'application.create': 'Создание заявки',
  'application.edit': 'Изменение заявки',
  'application.submit': 'Отправка в работу',
  'application.takeInWork': 'Взятие в работу',
  'application.assignExpert': 'Назначение эксперта',
  'application.sendToFsa': 'Отправка в FSA',
  'application.approve': 'Утверждение',
  'application.reject': 'Отклонение',
  'application.issueCertificate': 'Выпуск сертификата',
  'simulation.start': 'Запуск эмуляции',
  'simulation.stop': 'Остановка эмуляции',
  'workflow.invoice': 'Выставлен счёт',
  'workflow.fsa_registered': 'Регистрация в FSA',
  'workflow.reminder': 'Напоминание',
  'workflow.note': 'Системная запись'
}

function load() {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) || '[]')
    return Array.isArray(list) ? list : []
  } catch {
    return []
  }
}

let seq = Date.now()

export const useAuditStore = defineStore('audit', {
  state: () => ({ entries: load() }),
  actions: {
    log(entry) {
      const e = {
        id: ++seq,
        at: new Date().toISOString(),
        result: 'success',
        source: 'api',
        ...entry,
        actionLabel: AUDIT_ACTION_LABELS[entry.action] || entry.action
      }
      this.entries.unshift(e)
      if (this.entries.length > MAX) this.entries.length = MAX
      this.persist()
      return e
    },
    clear() {
      this.entries = []
      this.persist()
    },
    persist() {
      try { localStorage.setItem(KEY, JSON.stringify(this.entries)) } catch { /* quota / private mode */ }
    }
  }
})

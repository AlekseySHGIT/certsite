import type { Pool } from 'pg'

export interface AuditEntry {
  actor?: { id: string; name: string; role: string; impersonatedBy?: { id: string; name: string } } | null
  action: string
  targetType?: string
  targetId?: string
  targetLabel?: string
  result?: 'success' | 'failure'
  message?: string
  details?: Record<string, unknown>
  ip?: string
  userAgent?: string
  source?: 'api' | 'workflow' | 'simulation'
}

/** Writes an entry to the audit journal ("Запросы"). Never throws — logging must not break requests. */
export class Audit {
  constructor(private pool: Pool) {}

  async write(e: AuditEntry) {
    try {
      await this.pool.query(
        `INSERT INTO audit_log (actor_id, actor_name, actor_role, impersonated_by, action, target_type, target_id, target_label,
                                result, message, details, ip, user_agent, source)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
        [
          e.actor?.id ?? null,
          e.actor?.name ?? null,
          e.actor?.role ?? null,
          e.actor?.impersonatedBy ? `${e.actor.impersonatedBy.name} (${e.actor.impersonatedBy.id})` : null,
          e.action,
          e.targetType ?? null,
          e.targetId ?? null,
          e.targetLabel ?? null,
          e.result ?? 'success',
          e.message ?? null,
          e.details ?? {},
          e.ip ?? null,
          e.userAgent?.slice(0, 300) ?? null,
          e.source ?? 'api'
        ]
      )
    } catch (err) {
      console.error('[audit] failed to write entry', (err as Error).message)
    }
  }
}

export const ACTION_LABELS: Record<string, string> = {
  'auth.login': 'Вход в систему',
  'auth.login_failed': 'Неудачный вход',
  'auth.logout': 'Выход',
  'auth.refresh': 'Продление сессии',
  'auth.refresh_failed': 'Ошибка продления сессии',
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

import { describe, it, expect, beforeEach } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { useApplicationStore } from '@/stores/applicationStore'
import { useAuthStore } from '@/stores/auth'

/**
 * Feature: Управление заявками
 *   Пользователи с разными ролями работают с заявками на сертификацию:
 *   создание, редактирование, назначение экспертов, смена статусов
 */
describe('Feature: Управление заявками', () => {
  let applicationStore
  let authStore

  beforeEach(async () => {
    setActivePinia(createPinia())
    localStorage.clear()
    applicationStore = useApplicationStore()
    authStore = useAuthStore()
    await applicationStore.loadApplicationsFromApi()
  })

  describe('Scenario: Загрузка списка заявок', () => {
    it('Given приложение запущено, Then заявки загружены из API', () => {
      expect(applicationStore.applications.length).toBeGreaterThan(0)
      expect(applicationStore.applications[0]).toHaveProperty('appNumber')
      expect(applicationStore.applications[0]).toHaveProperty('status')
    })
  })

  describe('Scenario: Поиск заявки по идентификатору', () => {
    it('Then getApplication находит заявку по id, uuid и номеру', () => {
      // по строковому id
      expect(applicationStore.getApplication('app-569')?.appNumber).toBe('569')
      // по uuid
      expect(applicationStore.getApplication('f8c3de3d-1d35-4e99-9c5c-bbc88a2bc568')?.id).toBe('app-569')
      // по номеру заявки
      expect(applicationStore.getApplication('569')?.id).toBe('app-569')
      // несуществующая заявка
      expect(applicationStore.getApplication('nonexistent-id')).toBeUndefined()
    })
  })

  describe('Scenario: Создание заявки', () => {
    it('Given данные формы, When createApplication, Then заявка появляется в списке', async () => {
      const before = applicationStore.applications.length

      const result = await applicationStore.createApplication({
        title: 'Тестовая заявка',
        type: '9',
        applicant: 'ООО "Тест"',
        cost: 1000
      })

      expect(result.success).toBe(true)
      expect(applicationStore.applications.length).toBe(before + 1)
      const created = applicationStore.getApplication(result.data.id)
      expect(created).toBeTruthy()
      expect(created.title).toContain('Сертификация')
    })
  })

  describe('Scenario: Редактирование заявки сохраняет строковый id', () => {
    it('Given заявка с id "app-569", When saveApplication, Then изменения применяются к той же заявке', async () => {
      const result = await applicationStore.saveApplication('app-569', {
        id: 'app-569',
        title: 'Обновлённый заголовок',
        status: 'in_progress'
      })

      expect(result.success).toBe(true)
      const updated = applicationStore.getApplication('app-569')
      expect(updated.title).toBe('Обновлённый заголовок')
      expect(updated.status).toBe('in_progress')
    })
  })

  describe('Scenario: Эксперт берёт заявку в работу', () => {
    it('Given роль expert и заявка-черновик без эксперта, When selfAssign, Then заявка назначается эксперту', async () => {
      await authStore.login('expert@expert.cc', 'expert@expert.cc')
      // эксперт Петр Николаевич, id=4; app-566 статус completed — возьмём draft
      const draft = applicationStore.applications.find(a => a.status === 'draft')
      expect(draft.expertId ?? null).toBeNull()

      applicationStore.selfAssignApplication(draft.id)

      const assigned = applicationStore.getApplication(draft.id)
      expect(assigned.expertId).toBe(4)
      expect(assigned.expert).toBe('Петр Николаевич')
      expect(assigned.status).toBe('in_progress')
    })

    it('Given роль client, When selfAssign, Then заявка не назначается', async () => {
      await authStore.login('client@client.cc', 'client@client.cc')
      const draft = applicationStore.applications.find(a => a.status === 'draft')

      applicationStore.selfAssignApplication(draft.id)

      expect(applicationStore.getApplication(draft.id).expertId ?? null).toBeNull()
    })
  })

  describe('Scenario: Администратор назначает эксперта', () => {
    it('Given роль admin, When adminAssignApplication, Then эксперт назначен', async () => {
      await authStore.login('admin@admin.cc', 'admin@admin.cc')
      const draft = applicationStore.applications.find(a => a.status === 'draft')

      applicationStore.adminAssignApplication(draft.id, 5, 'Иван Сергеевич')

      const assigned = applicationStore.getApplication(draft.id)
      expect(assigned.expertId).toBe(5)
      expect(assigned.status).toBe('in_progress')
    })

    it('Given роль manager, When adminAssignApplication, Then назначение не выполняется', async () => {
      await authStore.login('manager@manager.cc', 'manager@manager.cc')
      const draft = applicationStore.applications.find(a => a.status === 'draft')

      applicationStore.adminAssignApplication(draft.id, 5, 'Иван Сергеевич')

      expect(applicationStore.getApplication(draft.id).expertId ?? null).toBeNull()
    })
  })

  describe('Scenario: Отправка заявки во внешнюю систему', () => {
    it('When submitApplication, Then статус меняется на pending', async () => {
      const result = await applicationStore.submitApplication('app-568')

      expect(result.success).toBe(true)
      expect(applicationStore.getApplication('app-568').status).toBe('pending')
    })
  })

  describe('Scenario: Генерация сертификата', () => {
    it('When generateCertificate, Then заявка получает certificateUrl и статус completed', async () => {
      const result = await applicationStore.generateCertificate('app-568')

      expect(result.success).toBe(true)
      const app = applicationStore.getApplication('app-568')
      expect(app.certificateUrl).toContain('/certificates/')
      expect(app.status).toBe('completed')
    })
  })

  describe('Scenario: Фильтрация по ролям', () => {
    it('Given admin, Then видны все заявки', async () => {
      await authStore.login('admin@admin.cc', 'admin@admin.cc')
      expect(applicationStore.getFilteredApplications.length).toBe(applicationStore.applications.length)
    })

    it('Given guest, Then список пуст', () => {
      expect(applicationStore.getFilteredApplications).toEqual([])
    })
  })
})

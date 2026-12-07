import { describe, it, expect, beforeEach } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { useAuthStore, USER_ROLES } from '@/stores/auth'
import { ability } from '@/casl-setup'

/**
 * Feature: Аутентификация и авторизация
 *   Как пользователь системы сертификации
 *   Я хочу входить под своей ролью и видеть только доступные мне функции
 */
describe('Feature: Аутентификация', () => {
  let authStore

  beforeEach(() => {
    setActivePinia(createPinia())
    localStorage.clear()
    authStore = useAuthStore()
  })

  describe('Scenario: Неавторизованный пользователь', () => {
    it('Given приложение загружено, Then пользователь является гостем', () => {
      expect(authStore.isAuthenticated).toBe(false)
      expect(authStore.role).toBe('guest')
      expect(authStore.user).toBeNull()
      expect(authStore.userDisplayName).toBe('')
    })
  })

  describe('Scenario: Вход менеджера', () => {
    it('Given верные учётные данные менеджера, When выполняется вход, Then назначается роль manager', async () => {
      // When
      const result = await authStore.login('manager@manager.cc', 'manager@manager.cc')

      // Then
      expect(result).toBe(true)
      expect(authStore.isAuthenticated).toBe(true)
      expect(authStore.role).toBe('manager')
      expect(authStore.isManager).toBe(true)
      expect(authStore.token).toBeTruthy()
      expect(localStorage.getItem('auth_token')).toBeTruthy()
      // And CASL ability обновлена под роль
      expect(ability.can('approve', 'Application')).toBe(true)
      expect(ability.can('manage', 'Invoice')).toBe(true)
    })
  })

  describe('Scenario: Вход клиента-посредника (группа 2)', () => {
    it('Given учётные данные клиента группы, When вход выполнен, Then роль маппится в client, а группа сохраняется в user', async () => {
      const result = await authStore.login('client2@client.cc', 'client2@client.cc')

      expect(result).toBe(true)
      expect(authStore.role).toBe('client')
      expect(authStore.user.role).toBe('client_group_2')
      expect(authStore.user.companyName).toBe('ООО "Посредник"')
      expect(authStore.assignedClients).toHaveLength(2)
      expect(ability.can('create', 'Application')).toBe(true)
    })
  })

  describe('Scenario: Неверные учётные данные', () => {
    it('Given несуществующий пользователь, When вход, Then ошибка "Неверный email или пароль"', async () => {
      await expect(authStore.login('wrong@test.ru', 'secret')).rejects.toThrow('Неверный email или пароль')
      expect(authStore.isAuthenticated).toBe(false)
      expect(authStore.error).toBeTruthy()
    })
  })

  describe('Scenario: Вход с объектом credentials (форма регистрации)', () => {
    it('Given объект {email, password}, When login, Then вход выполняется', async () => {
      const result = await authStore.login({ email: 'admin@admin.cc', password: 'admin@admin.cc' })

      expect(result).toBe(true)
      expect(authStore.isAdmin).toBe(true)
      expect(authStore.canManageUsers).toBe(true)
    })
  })

  describe('Scenario: Демо-регистрация нового пользователя', () => {
    it('Given email равный паролю (demo-правило), When login, Then создаётся пользователь с ролью по префиксу', async () => {
      await authStore.login('newclient@test.ru', 'newclient@test.ru')
      expect(authStore.isAuthenticated).toBe(true)
      expect(authStore.role).toBe('client')

      await authStore.login('admin@new.ru', 'admin@new.ru')
      expect(authStore.role).toBe('admin')
    })
  })

  describe('Scenario: Выход из системы', () => {
    it('Given авторизованный пользователь, When logout, Then сессия и права сбрасываются', async () => {
      await authStore.login('expert@expert.cc', 'expert@expert.cc')
      expect(authStore.isExpert).toBe(true)

      authStore.logout()

      expect(authStore.isAuthenticated).toBe(false)
      expect(authStore.role).toBe('guest')
      expect(authStore.user).toBeNull()
      expect(localStorage.getItem('auth_token')).toBeNull()
      expect(localStorage.getItem('user')).toBeNull()
      expect(ability.can('create', 'Application')).toBe(false)
      expect(ability.can('read', 'News')).toBe(true)
    })
  })

  describe('Scenario: Восстановление сессии после перезагрузки', () => {
    it('Given пользователь вошёл ранее, When checkAuth, Then сессия восстанавливается', async () => {
      await authStore.login('client1@client.cc', 'client1@client.cc')

      // Имитация новой сессии приложения
      setActivePinia(createPinia())
      const freshStore = useAuthStore()
      expect(freshStore.isAuthenticated).toBe(false)

      const restored = await freshStore.checkAuth()

      expect(restored).toBe(true)
      expect(freshStore.isAuthenticated).toBe(true)
      expect(freshStore.user.email).toBe('client1@client.cc')
      expect(freshStore.role).toBe('client')
    })

    it('Given пустой localStorage, When checkAuth, Then возвращается guest', async () => {
      const restored = await authStore.checkAuth()
      expect(restored).toBe(false)
      expect(authStore.role).toBe('guest')
    })
  })

  describe('Scenario: Обновление профиля', () => {
    it('Given авторизованный пользователь, When updateUserProfile, Then данные сохраняются и персистятся', async () => {
      await authStore.login('client@client.cc', 'client@client.cc')

      await authStore.updateUserProfile({ phone: '+7 (999) 000-11-22', inn: '1234567890' })

      expect(authStore.user.phone).toBe('+7 (999) 000-11-22')
      expect(authStore.user.inn).toBe('1234567890')

      const persisted = JSON.parse(localStorage.getItem('user'))
      expect(persisted.inn).toBe('1234567890')
    })
  })

  describe('Scenario: Ролевые геттеры', () => {
    it.each([
      ['admin@admin.cc', { approve: true, assign: true, selfAssign: false, manageUsers: true }],
      ['manager@manager.cc', { approve: true, assign: false, selfAssign: false, manageUsers: false }],
      ['expert@expert.cc', { approve: true, assign: false, selfAssign: true, manageUsers: false }],
      ['client@client.cc', { approve: false, assign: false, selfAssign: false, manageUsers: false }]
    ])('Given роль %s, Then доступы соответствуют роли', async (email, expected) => {
      await authStore.login(email, email)

      expect(authStore.canApproveApplications).toBe(expected.approve)
      expect(authStore.canAssignApplications).toBe(expected.assign)
      expect(authStore.canSelfAssignApplications).toBe(expected.selfAssign)
      expect(authStore.canManageUsers).toBe(expected.manageUsers)
    })
  })
})

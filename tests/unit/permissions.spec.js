import { describe, it, expect, beforeEach } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { usePermissionStore } from '@/stores/permissionStore'
import { useAuthStore } from '@/stores/auth'

/**
 * Feature: Права доступа к разделам
 *   Система ограничивает доступ к страницам в зависимости от роли пользователя
 */
describe('Feature: Права доступа (permissionStore)', () => {
  let permissionStore
  let authStore

  beforeEach(async () => {
    setActivePinia(createPinia())
    localStorage.clear()
    permissionStore = usePermissionStore()
    authStore = useAuthStore()
    await permissionStore.loadPermissions()
  })

  describe('Scenario: Гость видит только публичные страницы', () => {
    it('Given роль guest, Then доступны /, /news, /about, /login; недоступны заявки и настройки', () => {
      permissionStore.setUserRole('guest')

      expect(permissionStore.canAccess('/')).toBe(true)
      expect(permissionStore.canAccess('/news')).toBe(true)
      expect(permissionStore.canAccess('/about')).toBe(true)
      expect(permissionStore.canAccess('/login')).toBe(true)

      expect(permissionStore.canAccess('/applications')).toBe(false)
      expect(permissionStore.canAccess('/settings')).toBe(false)
      expect(permissionStore.canAccess('/profile')).toBe(false)
    })
  })

  describe('Scenario: Клиент', () => {
    it('Given роль client, Then доступны заявки и создание, недоступны настройки', () => {
      permissionStore.setUserRole('client')

      expect(permissionStore.canAccess('/applications')).toBe(true)
      expect(permissionStore.canAccess('/application/create')).toBe(true)
      expect(permissionStore.canAccess('/personal-account')).toBe(true)
      // динамический маршрут /application/:id/edit
      expect(permissionStore.canAccess('/application/app-569/edit')).toBe(true)

      expect(permissionStore.canAccess('/settings')).toBe(false)
    })
  })

  describe('Scenario: Эксперт', () => {
    it('Given роль expert, Then нет создания заявок, но есть просмотр и кабинет', () => {
      permissionStore.setUserRole('expert')

      expect(permissionStore.canAccess('/applications')).toBe(true)
      expect(permissionStore.canAccess('/application/create')).toBe(false)
      expect(permissionStore.canAccess('/personal-account')).toBe(true)
    })
  })

  describe('Scenario: Администратор', () => {
    it('Given роль admin, Then доступ ко всему (*)', () => {
      permissionStore.setUserRole('admin')

      expect(permissionStore.canAccess('/settings')).toBe(true)
      expect(permissionStore.canAccess('/applications')).toBe(true)
      expect(permissionStore.canAccess('/any/path/at/all')).toBe(true)
    })
  })

  describe('Scenario: Действия по ролям', () => {
    it('canPerformAction отражает разрешённые действия', () => {
      permissionStore.setUserRole('client')
      expect(permissionStore.canPerformAction('create')).toBe(true)
      expect(permissionStore.canPerformAction('approve')).toBe(false)

      permissionStore.setUserRole('expert')
      expect(permissionStore.canPerformAction('self-assign')).toBe(true)
      expect(permissionStore.canPerformAction('create')).toBe(false)

      permissionStore.setUserRole('admin')
      expect(permissionStore.canPerformAction('anything')).toBe(true)
    })
  })

  describe('Scenario: Администратор меняет права через настройки', () => {
    it('Given сохранённые новые права, Then canAccess учитывает их', () => {
      permissionStore.updatePermissions({
        client: { paths: ['/', '/news'], actions: ['view'] }
      })

      permissionStore.setUserRole('client')
      expect(permissionStore.canAccess('/news')).toBe(true)
      expect(permissionStore.canAccess('/applications')).toBe(false)
    })
  })

  describe('Scenario: CASL-геттеры синхронизированы с ролью auth', () => {
    it('Given вход эксперта, Then canCreateApplication = false, canViewApplications = true', async () => {
      await authStore.login('expert@expert.cc', 'expert@expert.cc')
      permissionStore.setUserRole(authStore.role)

      expect(permissionStore.canViewApplications).toBe(true)
      expect(permissionStore.canCreateApplication).toBe(false)
      expect(permissionStore.canManageAll).toBe(false)
    })
  })
})

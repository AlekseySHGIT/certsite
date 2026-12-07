import { describe, it, expect, beforeEach } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import router from '@/router'
import { useAuthStore } from '@/stores/auth'

/**
 * Feature: Навигационные ограждения
 *   Роутер перенаправляет пользователей в зависимости от роли и авторизации
 */
describe('Feature: Navigation guards', () => {
  let authStore

  beforeEach(() => {
    setActivePinia(createPinia())
    localStorage.clear()
    authStore = useAuthStore()
    authStore.logout()
  })

  describe('Scenario: Гость пытается открыть защищённую страницу', () => {
    it('When переход на /applications без авторизации, Then редирект на /login', async () => {
      await router.push('/applications')
      expect(router.currentRoute.value.name).toBe('login')
    })

    it('When переход на /settings без авторизации, Then редирект на /login', async () => {
      await router.push('/settings')
      expect(router.currentRoute.value.name).toBe('login')
    })
  })

  describe('Scenario: Гость открывает публичные страницы', () => {
    it.each(['/', '/news', '/about', '/docs', '/login', '/register'])(
      'Given страница %s, Then доступ разрешён',
      async (path) => {
        await router.push(path)
        expect(router.currentRoute.value.path).toBe(path)
      }
    )
  })

  describe('Scenario: Клиент открывает админскую страницу', () => {
    it('Given авторизованный клиент, When переход на /settings, Then редирект на главную', async () => {
      await authStore.login('client@client.cc', 'client@client.cc')

      await router.push('/settings')
      expect(router.currentRoute.value.name).toBe('home')
    })

    it('Given авторизованный клиент, When переход на /applications, Then доступ разрешён', async () => {
      await authStore.login('client@client.cc', 'client@client.cc')

      await router.push('/applications')
      expect(router.currentRoute.value.name).toBe('applications')
    })
  })

  describe('Scenario: Администратор открывает настройки', () => {
    it('Given авторизованный admin, When переход на /settings, Then доступ разрешён', async () => {
      await authStore.login('admin@admin.cc', 'admin@admin.cc')

      await router.push('/settings')
      expect(router.currentRoute.value.name).toBe('settings')
    })
  })

  describe('Scenario: Несуществующий маршрут', () => {
    it('When переход на несуществующий путь, Then редирект на главную', async () => {
      await router.push('/no-such-page')
      expect(router.currentRoute.value.name).toBe('home')
    })
  })
})

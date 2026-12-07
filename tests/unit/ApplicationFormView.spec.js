import { describe, it, expect, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { setActivePinia, createPinia } from 'pinia'
import { createVuetify } from 'vuetify'
import * as components from 'vuetify/components'
import * as directives from 'vuetify/directives'
import { VTextField, VSelect, VTextarea, VTabs } from 'vuetify/components'
import { createRouter, createMemoryHistory } from 'vue-router'
import ApplicationFormView from '@/views/ApplicationFormView.vue'
import { useApplicationStore } from '@/stores/applicationStore'
import { useAuthStore } from '@/stores/auth'

const vuetify = createVuetify({ components, directives })

const createTestRouter = () =>
  createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'home', component: { template: '<div />' } },
      { path: '/applications', name: 'applications', component: { template: '<div />' } },
      { path: '/application/create', name: 'application-create', component: ApplicationFormView },
      { path: '/application/:id/edit', name: 'application-edit', component: ApplicationFormView }
    ]
  })

const fieldWithLabel = (wrapper, label) =>
  [...wrapper.findAllComponents(VTextField),
   ...wrapper.findAllComponents(VSelect),
   ...wrapper.findAllComponents(VTextarea)]
    .filter(c => c.props('label') === label)

// VSelect renders an inner VTextField with the same label — emit on the
// outer VSelect so v-model actually updates.
const selectWithLabel = (wrapper, label) =>
  wrapper.findAllComponents(VSelect).filter(c => c.props('label') === label)

/**
 * Feature: Форма заявки
 *   Пользователь создаёт и редактирует заявки на сертификацию.
 *   Форма показывает поля в зависимости от типа заявки и ответов на вопросы.
 */
describe('Feature: Форма заявки', () => {
  let wrapper
  let router
  let applicationStore
  let authStore

  const waitForNavigation = () => new Promise(r => setTimeout(r, 50))

  const mountView = async (path = '/application/create') => {
    router = createTestRouter()
    await router.push(path)
    await router.isReady()

    wrapper = mount(ApplicationFormView, {
      global: { plugins: [vuetify, router] }
    })
  }

  beforeEach(() => {
    setActivePinia(createPinia())
    localStorage.clear()
    applicationStore = useApplicationStore()
    authStore = useAuthStore()
  })

  describe('Scenario: Открытие формы создания', () => {
    it('Given режим создания, Then отображаются вкладки типов и базовые поля', async () => {
      await mountView('/application/create')

      expect(wrapper.findComponent(VTabs).exists()).toBe(true)
      expect(wrapper.text()).toContain('Сохранить')
      expect(fieldWithLabel(wrapper, 'Название заявки').length).toBe(1)
      expect(fieldWithLabel(wrapper, 'Заявитель').length).toBeGreaterThanOrEqual(1)
      expect(fieldWithLabel(wrapper, 'ИНН').length).toBeGreaterThanOrEqual(1)
    })
  })

  describe('Scenario: Выбор типа «Легкая промышленность»', () => {
    it('When выбрана вкладка light, Then показывается заголовок и блок протоколов', async () => {
      await mountView('/application/create')

      // When — переключаем вкладку
      await wrapper.findComponent(VTabs).vm.$emit('update:modelValue', 'light')
      await wrapper.vm.$nextTick()

      // Then
      expect(wrapper.text()).toContain('«Легкая промышленность»')
      expect(fieldWithLabel(wrapper, 'У вас свой протокол').length).toBeGreaterThanOrEqual(1)
      expect(fieldWithLabel(wrapper, 'Лаборатория').length).toBeGreaterThanOrEqual(1)
    })
  })

  describe('Scenario: У заявителя свой протокол', () => {
    it('Given тип light и ответ "Да" на свой протокол, Then видны поля протокола, а счётчик скрыт', async () => {
      await authStore.login('client@client.cc', 'client@client.cc')
      await mountView('/application/create')
      await wrapper.findComponent(VTabs).vm.$emit('update:modelValue', 'light')
      await wrapper.vm.$nextTick()

      // When — отвечаем "Да" на вопрос о своём протоколе
      const protocolSelect = selectWithLabel(wrapper, 'У вас свой протокол')[0]
      await protocolSelect.vm.$emit('update:modelValue', 'Да')
      await wrapper.vm.$nextTick()

      // Then
      expect(fieldWithLabel(wrapper, 'Дата выдачи протокола').length).toBeGreaterThanOrEqual(1)
      expect(fieldWithLabel(wrapper, 'Кто выдал протокол').length).toBeGreaterThanOrEqual(1)
      expect(fieldWithLabel(wrapper, 'Продукция в протоколе').length).toBeGreaterThanOrEqual(1)
      expect(fieldWithLabel(wrapper, 'Количество протоколов').length).toBe(0)
    })
  })

  describe('Scenario: Своего протокола нет — нужны поля наименований по количеству', () => {
    it('Given тип light, "Нет" протокола и количество 3, Then видно 3 поля наименований', async () => {
      await mountView('/application/create')
      await wrapper.findComponent(VTabs).vm.$emit('update:modelValue', 'light')
      await wrapper.vm.$nextTick()

      const countField = selectWithLabel(wrapper, 'Количество протоколов')[0]
      await countField.vm.$emit('update:modelValue', '3')
      await wrapper.vm.$nextTick()

      expect(fieldWithLabel(wrapper, 'Наименование продукции для ПИ №1').length).toBe(1)
      expect(fieldWithLabel(wrapper, 'Наименование продукции для ПИ №2').length).toBe(1)
      expect(fieldWithLabel(wrapper, 'Наименование продукции для ПИ №3').length).toBe(1)
      expect(fieldWithLabel(wrapper, 'Наименование продукции для ПИ №4').length).toBe(0)
    })
  })

  describe('Scenario: Сохранение новой заявки', () => {
    it('Given клиент, When нажата кнопка "Сохранить", Then заявка добавляется в стор черновиком и идёт переход к списку', async () => {
      await authStore.login('client@client.cc', 'client@client.cc')
      await mountView('/application/create')
      await wrapper.findComponent(VTabs).vm.$emit('update:modelValue', 'heavy')
      await wrapper.vm.$nextTick()

      const before = applicationStore.applications.length

      const saveButton = wrapper.findAll('button').find(b => b.text().includes('Сохранить'))
      await saveButton.trigger('click')
      await waitForNavigation()

      expect(applicationStore.applications.length).toBe(before + 1)
      expect(applicationStore.applications[0].status).toBe('draft')
      expect(applicationStore.applications[0].history[0].type).toBe('created')
      expect(router.currentRoute.value.path).toBe('/applications')
    })

    it('Given гость, When сохранение, Then заявка не создаётся (правило: нужен вход)', async () => {
      await mountView('/application/create')
      const before = applicationStore.applications.length
      const saveButton = wrapper.findAll('button').find(b => b.text().includes('Сохранить'))
      await saveButton.trigger('click')
      await waitForNavigation()
      expect(applicationStore.applications.length).toBe(before)
    })
  })

  describe('Scenario: Отмена', () => {
    it('When нажата кнопка "Отменить", Then возврат к списку заявок без сохранения', async () => {
      await mountView('/application/create')
      const before = applicationStore.applications.length

      const cancelButton = wrapper.findAll('button').find(b => b.text().includes('Отменить'))
      await cancelButton.trigger('click')
      await waitForNavigation()

      expect(applicationStore.applications.length).toBe(before)
      expect(router.currentRoute.value.path).toBe('/applications')
    })
  })

  describe('Scenario: Редактирование заявки сохраняет id', () => {
    it('Given менеджер и заявка app-569, When сохранение, Then id остаётся строковым и заявка обновляется', async () => {
      await authStore.login('manager@manager.cc', 'manager@manager.cc')
      await applicationStore.loadApplicationsFromApi()
      await mountView('/application/app-569/edit')
      // ждём загрузку данных приложения (setTimeout внутри onMounted)
      await new Promise(r => setTimeout(r, 150))

      const saveButton = wrapper.findAll('button').find(b => b.text().includes('Сохранить'))
      await saveButton.trigger('click')
      await waitForNavigation()

      const saved = applicationStore.getApplication('app-569')
      expect(saved).toBeTruthy()
      expect(saved.id).toBe('app-569')
      expect(router.currentRoute.value.path).toBe('/applications')
    })
  })
})

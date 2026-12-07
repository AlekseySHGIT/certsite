import { defineStore } from 'pinia'
import { useAuthStore } from './auth'
import { api } from '@/services/api'
import { isBackendMode } from '@/services/mode'
import { backendApi } from '@/services/backendApi'
import { useAuditStore } from './auditStore'
import { DEMO_USERS, baseRole } from '@/data/demoUsers'
import {
  ACTIONS, BASE_PRICES, STATUS_LABELS, TASK_TYPE_CODES,
  RuleViolation, allowedActions, assertAllowed, canView, toRuleState
} from '@/domain/workflowRules'

const demoClients = DEMO_USERS.filter(u => baseRole(u.role) === 'client')
const normQuotes = (s) => String(s || '').replace(/[«»"]/g, '"').toLowerCase()
let demoSeq = 900
const uid = () => (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : `id-${Date.now()}-${Math.random().toString(16).slice(2)}`)
const nowParts = () => {
  const d = new Date()
  return { date: d.toLocaleDateString('ru-RU'), time: d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }) }
}

/** Gives mock applications an owner, an expert id and a history so demo rules can work on them. */
function normalizeDemoApp(app, index = 0) {
  const a = { ...app }
  if (a.clientId == null || typeof a.clientId === 'string' && !/^\d+$/.test(a.clientId)) {
    const byName = demoClients.find(c => normQuotes(a.client).includes(normQuotes(c.companyName || c.name)))
    a.clientId = (byName || demoClients[(Number(a.appNumber) || index) % demoClients.length]).id
  }
  if (!a.client || a.client === '') a.client = DEMO_USERS.find(u => u.id === a.clientId)?.name || ''
  if (a.expertId == null && a.expert && a.expert !== 'Не закреплен') {
    const ex = DEMO_USERS.find(u => baseRole(u.role) === 'expert' && u.name === a.expert)
    if (ex) a.expertId = ex.id
  }
  if (!a.expertId) a.expert = 'Не закреплен'
  if (!Array.isArray(a.history)) {
    a.history = [{ id: uid(), at: new Date().toISOString(), type: 'created', status: a.status || 'draft', actor: a.client || 'Клиент', actorRole: 'client', message: `Заявка создана ${a.date || ''} ${a.time || ''}`.trim() }]
  }
  return a
}

export const useApplicationStore = defineStore('application', {
  state: () => ({
    applications: [
      {
        id: 1,
        title: 'Подтверждение соответствия продукции согласно дог',
        docNumber: '470',
        docDate: '04 апреля 2021',
        appNumber: '569',
        date: '26.07.2024',
        time: '16:22',
        status: 'completed',
        statusDetails: '1',
        cost: '5100.00',
        manager: 'Петров И.С.',
        expert: 'Петр Николаевич',
        expertId: 4,
        clientId: 'client1',
        type: 'light',
        selected: false,
        declarationType: 'Декларирование',
        applicant: 'ООО Тестовая Компания',
        thirdParty: 'Нет',
        inn: '7712345678',
        regType: 'ОГРН',
        regNumber: '1234567890123',
        legalAddress: 'г. Москва, ул. Тестовая, д. 1',
        actualAddress: 'г. Москва, ул. Тестовая, д. 1',
        phone: '+7 (495) 123-45-67',
        email: 'test@company.ru',
        directorName: 'Иванов Иван Иванович',
        directorPosition: 'Генеральный директор',
        onBehalf: 'Генерального директора',
        productName: 'Одежда текстильная: футболки, майки',
        tnVedCode: '6109100000',
        storageConditions: 'Хранить в сухом помещении при температуре от +5 до +25°C',
        productDocument: 'ГОСТ 31408-2009',
        standards: 'ГОСТ 31408-2009, ГОСТ Р ИСО 3758-2007',
        manufacturerSameAsApplicant: 'Да',
        foreignManufacturer: 'Нет',
        manufacturerName: 'ООО Тестовая Компания',
        manufacturerLegalAddress: 'г. Москва, ул. Тестовая, д. 1',
        manufacturerActualAddress: 'г. Москва, ул. Тестовая, д. 1',
        additionalFactories: '',
        productionType: 'Серийный выпуск',
        scheme: '1Д - серийный выпуск + срок действия',
        validityPeriod: '3 года',
        laboratory: 'ГК ОС «Промбезопасность»',
        ownProtocol: 'Нет',
        protocolCount: '1',
        comments: '',
        regulations: [
          { name: 'ТР ТС 005 2011 "О безопасности упаковки"', selected: false },
          { name: 'ТР ТС 009 2011 "О безопасности парфюмерно-косметической продукции"', selected: false },
          { name: 'ТР ТС 007 2011 "О безопасности продукции, предназначенной для детей и подростков"', selected: false },
          { name: 'ТР ТС 017/2011 "О безопасности продукции легкой промышленности"', selected: true },
          { name: 'ТР ТС 025/2012 «О безопасности мебельной продукции»', selected: false },
          { name: 'ПИЩА', selected: false }
        ]
      },
      {
        id: 2,
        title: 'Подтверждение соответствия продукции согласно дог',
        docNumber: '470',
        docDate: '04 апреля 2021',
        appNumber: '568',
        date: '26.07.2024',
        time: '16:20',
        status: 'in_progress',
        statusDetails: '1',
        cost: '5100.00',
        manager: 'Сидоров В.М.',
        expert: 'Иван Сергеевич',
        expertId: 5,
        clientId: 'client2',
        type: 'heavy',
        selected: false,
        declarationType: 'Сертификация'
      },
      {
        id: 3,
        title: 'Руководство по эксплуатации согласно дог',
        docNumber: '471',
        docDate: '05 апреля 2021',
        appNumber: '570',
        date: '27.07.2024',
        time: '10:15',
        status: 'draft',
        statusDetails: '1',
        cost: '1300.00',
        manager: 'Не закреплен',
        expert: 'Не закреплен',
        expertId: null,
        clientId: null,
        type: 'manual',
        selected: false,
        additionalInfo: '484'
      },
      {
        id: 4,
        title: 'Руководство по эксплуатации согласно дог',
        docNumber: '472',
        docDate: '06 апреля 2021',
        appNumber: '571',
        date: '28.07.2024',
        time: '14:30',
        status: 'draft',
        statusDetails: '1',
        cost: '1300.00',
        manager: 'Не закреплен',
        expert: 'Не закреплен',
        expertId: null,
        clientId: null,
        type: 'manual',
        selected: false,
        additionalInfo: '485'
      },
      {
        id: 5,
        title: 'Обоснование безопасности согласно дог',
        docNumber: '474',
        docDate: '08 апреля 2021',
        appNumber: '573',
        date: '30.07.2024',
        time: '11:20',
        status: 'draft',
        statusDetails: '1',
        cost: '1450.00',
        manager: 'Не закреплен',
        expert: 'Не закреплен',
        expertId: null,
        clientId: null,
        type: 'safety',
        selected: false,
        additionalInfo: '486'
      },
      {
        id: 6,
        title: 'ТУ согласно дог',
        docNumber: '475',
        docDate: '09 апреля 2021',
        appNumber: '574',
        date: '31.07.2024',
        time: '16:40',
        status: 'draft',
        statusDetails: '1',
        cost: '1200.00',
        manager: 'Не закреплен',
        expert: 'Не закреплен',
        expertId: null,
        clientId: null,
        type: 'tu',
        selected: false,
        additionalInfo: '487'
      },
      {
        id: 7,
        title: 'Подтверждение соответствия продукции согласно дог',
        docNumber: '476',
        docDate: '10 апреля 2021',
        appNumber: '575',
        date: '01.08.2024',
        time: '13:10',
        status: 'in_progress',
        statusDetails: '1',
        cost: '1650.00',
        manager: 'Петров И.С.',
        expert: 'Петр Николаевич',
        expertId: 4,
        clientId: null,
        type: 'light',
        selected: false,
        additionalInfo: '488'
      }
    ]
  }),

  getters: {
    /** Applications the current user may see (backend already filters on the server). */
    visibleApplications: (state) => {
      if (isBackendMode()) return state.applications
      const authStore = useAuthStore()
      const actor = authStore.actor
      if (!actor) return []
      return state.applications.filter(app => canView(app, actor))
    },

    /** Workflow actions the current user can perform on an application. */
    actionsFor: () => (app) => {
      if (isBackendMode()) return app.allowedActions || []
      const authStore = useAuthStore()
      return authStore.actor ? allowedActions(app, authStore.actor) : []
    },

    getApplication: (state) => (id) => {
      console.log('ApplicationStore: Looking for application with ID:', id, 'Type:', typeof id)
      
      // Try to find by exact ID match (string or number)
      let application = state.applications.find(app => 
        app.id === id || 
        app.id === parseInt(id) ||
        app.uuid === id
      )
      
      // If not found, try to find by appNumber
      if (!application && typeof id === 'string') {
        // Extract appNumber from string IDs like 'ЛП 569' or 'ЛП-569' or 'app-569'
        const match = id.match(/(\d+)/)
        if (match && match[1]) {
          const appNumber = match[1]
          console.log('ApplicationStore: Trying to find by appNumber:', appNumber)
          application = state.applications.find(app => 
            app.appNumber === appNumber || 
            (app.id && app.id.toString().includes(appNumber))
          )
        }
      }
      
      console.log('ApplicationStore: Found application:', application)
      return application
    },
    
    getFilteredApplications: (state) => {
      const authStore = useAuthStore()
      if (authStore.isAdmin) {
        return state.applications
      }
      if (authStore.isManager) {
        return state.applications.filter(app => authStore.getAssignedClients.includes(app.clientId))
      }
      if (authStore.isExpert) {
        return state.applications.filter(app => {
          // For experts, show only:
          // 1. Draft or in_progress applications that are assigned to them
          if (app.expertId === authStore.user?.id) {
            return ['draft', 'in_progress'].includes(app.status)
          }
          // 2. Draft applications with no expert assigned
          if (!app.expertId && app.status === 'draft') {
            return true
          }
          return false
        })
      }
      if (authStore.user?.role === 'client') {
        return state.applications.filter(app => app.clientId === authStore.user?.id)
      }
      return []
    }
  },

  actions: {
    setApplications(applications) {
      // Copy the array so the store owns its list — the api module keeps its
      // own reference and mutates it (unshift etc.), which would otherwise
      // double-add entries through store.createApplication().
      this.applications = isBackendMode() ? [...applications] : applications.map((a, i) => normalizeDemoApp(a, i))
    },

    addApplication(application) {
      this.applications.push(application)
    },

    updateApplication(updatedApplication) {
      const index = this.applications.findIndex(app => app.id === updatedApplication.id)
      if (index !== -1) {
        this.applications[index] = updatedApplication
      }
    },

    deleteApplication(applicationId) {
      this.applications = this.applications.filter(app => app.id !== applicationId)
    },

    assignExpert(applicationId, expertId, expertName) {
      const application = this.applications.find(app => app.id === applicationId)
      if (application) {
        application.expertId = expertId
        application.expert = expertName
        application.status = 'in_progress'
      }
    },

    selfAssignApplication(applicationId) {
      const authStore = useAuthStore()
      if (authStore.isExpert && authStore.user) {
        this.assignExpert(applicationId, authStore.user.id, authStore.user.name)
      }
    },

    adminAssignApplication(applicationId, expertId, expertName) {
      const authStore = useAuthStore()
      if (authStore.isAdmin) {
        this.assignExpert(applicationId, expertId, expertName)
      }
    },
    
    // Load applications from API
    async loadApplicationsFromApi() {
      if (isBackendMode()) return this.refresh()
      try {
        console.log('Loading applications from API')
        const applications = await api.getApplications()
        console.log('Loaded applications from API:', applications)
        this.setApplications(applications)
        return applications
      } catch (error) {
        console.error('Failed to load applications from API:', error)
        return []
      }
    },
    
    // Create a new application
    async createApplication(applicationData) {
      try {
        console.log('Creating application with data:', applicationData)
        const result = await api.createApplication(applicationData)
        
        if (result.success && result.data) {
          this.addApplication(result.data)
          console.log('Application created successfully:', result.data)
        }
        
        return result
      } catch (error) {
        console.error('Failed to create application:', error)
        throw error
      }
    },
    
    // Update an existing application
    async saveApplication(applicationId, applicationData) {
      try {
        console.log('Saving application with ID:', applicationId, 'Data:', applicationData)
        const result = await api.updateApplication(applicationId, applicationData)
        
        if (result.success && result.data) {
          this.updateApplication(result.data)
          console.log('Application updated successfully:', result.data)
        }
        
        return result
      } catch (error) {
        console.error('Failed to update application:', error)
        throw error
      }
    },
    
    // Submit application to external system
    async submitApplication(applicationId) {
      try {
        const application = this.getApplication(applicationId)
        if (!application) {
          throw new Error('Application not found')
        }
        
        console.log('Submitting application to external system:', applicationId)
        const result = await api.submitApplication(application)
        
        if (result.success) {
          // Update application status
          application.status = 'pending'
          this.updateApplication(application)
        }
        
        return result
      } catch (error) {
        console.error('Failed to submit application:', error)
        throw error
      }
    },
    
    // Generate certificate for application
    async generateCertificate(applicationId) {
      try {
        console.log('Generating certificate for application:', applicationId)
        const result = await api.generateCertificate(applicationId)
        
        if (result.success) {
          const application = this.getApplication(applicationId)
          if (application) {
            application.certificateUrl = result.certificateUrl
            application.status = 'completed'
            this.updateApplication(application)
          }
        }
        
        return result
      } catch (error) {
        console.error('Failed to generate certificate:', error)
        throw error
      }
    },

    // ================= unified (demo | backend) workflow API =================

    /** Reloads the list: from the API (backend mode) or keeps the in-browser data (demo). */
    async refresh() {
      if (!isBackendMode()) return this.applications
      if (!backendApi.hasSession()) {
        this.applications = []
        return []
      }
      const list = await backendApi.listApplications()
      // keep checkbox selection across refreshes
      const selected = new Set(this.applications.filter(a => a.selected).map(a => a.id))
      this.applications = list.map(a => ({ ...a, selected: selected.has(a.id) }))
      return this.applications
    },

    /** Details incl. status history (workflow events). */
    async loadDetails(id) {
      if (isBackendMode()) return backendApi.getApplication(id)
      const app = this.getApplication(id)
      if (!app) throw new Error('Заявка не найдена')
      return { ...app, history: app.history || [], workflow: { id: `demo-${app.id}`, status: app.status === 'completed' ? 'COMPLETED' : 'RUNNING' } }
    },

    /** Create from the form. Returns the created application. */
    async createFromForm(data, submit = false) {
      if (isBackendMode()) {
        const created = await backendApi.createApplication(data, submit)
        this.applications.unshift(created)
        return created
      }
      const authStore = useAuthStore()
      return this.demoCreate(data, authStore.actor, submit)
    },

    /** Save changes from the form. */
    async saveFromForm(id, data) {
      if (isBackendMode()) {
        const updated = await backendApi.updateApplication(id, data)
        this.replaceApp(updated)
        return updated
      }
      const authStore = useAuthStore()
      return this.demoCommand(id, 'edit', authStore.actor, { data })
    },

    /** Runs a lifecycle action (submit, takeInWork, assignExpert, sendToFsa, approve, reject, issueCertificate). */
    async performAction(id, action, payload = {}) {
      if (isBackendMode()) {
        const updated = await backendApi.action(id, ACTIONS[action].path, payload)
        this.replaceApp(updated)
        return updated
      }
      const authStore = useAuthStore()
      return this.demoCommand(id, action, authStore.actor, payload)
    },

    replaceApp(app) {
      const i = this.applications.findIndex(a => a.id === app.id)
      if (i === -1) this.applications.unshift(app)
      else this.applications[i] = { ...app, selected: this.applications[i].selected }
    },

    // ---------------- demo engine (in-browser equivalent of the Temporal workflow) --------------

    demoCreate(data, actor, submit = false, source = 'api') {
      if (!actor) throw new Error('Требуется вход в систему')
      if (!['client', 'manager', 'admin'].includes(actor.role)) throw new Error('Эта роль не может создавать заявки')
      const { date, time } = nowParts()
      const typeCode = TASK_TYPE_CODES[data.taskType] || data.type || '9'
      demoSeq = Math.max(demoSeq, ...this.applications.map(a => Number(a.appNumber) || 0)) + 1
      const appNumber = String(demoSeq)
      const app = normalizeDemoApp({
        ...data,
        id: `app-${appNumber}`,
        uuid: uid(),
        appNumber,
        date,
        time,
        title: data.title || 'Заявка на сертификацию',
        type: typeCode,
        status: 'draft',
        clientId: actor.role === 'client' ? actor.id : (data.clientId ?? actor.id),
        client: actor.role === 'client' ? actor.name : (data.applicant || actor.name),
        manager: actor.role === 'manager' ? actor.name : '',
        expert: 'Не закреплен',
        expertId: null,
        selected: false,
        history: []
      })
      this.pushHistory(app, 'created', actor, 'Заявка создана')
      this.applications.unshift(app)
      this.demoAudit(actor, 'application.create', app, `Создана заявка №${app.appNumber}: ${app.title}`, 'success', source)
      if (submit) this.demoCommand(app.id, 'submit', actor, {}, source)
      return app
    },

    demoCommand(id, action, actor, payload = {}, source = 'api') {
      const app = this.applications.find(a => a.id === id || a.uuid === id)
      if (!app) throw new Error('Заявка не найдена')
      try {
        assertAllowed(toRuleState(app), action, actor, payload)
      } catch (e) {
        this.demoAudit(actor, `application.${action}`, app, e.message, 'failure', source)
        throw e
      }
      const label = `№${app.appNumber}`
      switch (action) {
        case 'edit': {
          const { id: _i, uuid: _u, status: _s, clientId: _c, expertId: _e, history: _h, appNumber: _n, ...clean } = payload.data || {}
          Object.assign(app, clean)
          if (app.status === 'rejected' && actor.role === 'client') {
            app.status = 'draft'
            this.pushHistory(app, 'edited', actor, 'Данные исправлены, заявка возвращена в черновик')
          } else {
            this.pushHistory(app, 'edited', actor, 'Данные заявки изменены')
          }
          break
        }
        case 'submit': {
          app.status = 'in_progress'
          app.rejectionReason = null
          if (actor.role === 'manager' && !app.manager) app.manager = actor.name
          this.pushHistory(app, 'submitted', actor, 'Заявка отправлена в работу')
          if (!app.invoiceNumber) {
            app.amount = app.cost = BASE_PRICES[app.type] || 1500
            app.invoiceNumber = `СЧ-${new Date().getFullYear()}-${String(app.appNumber).padStart(5, '0')}`
            this.pushHistory(app, 'invoice', null, `Выставлен счёт ${app.invoiceNumber} на ${app.amount.toLocaleString('ru-RU')} ₽`)
            this.demoAudit(null, 'workflow.invoice', app, `Выставлен счёт ${app.invoiceNumber}`, 'success', 'workflow')
          }
          break
        }
        case 'takeInWork':
          app.expertId = actor.id
          app.expert = actor.name
          this.pushHistory(app, 'expert_assigned', actor, `Эксперт ${actor.name} взял заявку в работу`)
          break
        case 'assignExpert': {
          const ex = DEMO_USERS.find(u => String(u.id) === String(payload.expertId) && baseRole(u.role) === 'expert')
          if (!ex) throw new RuleViolation('Эксперт не найден')
          app.expertId = ex.id
          app.expert = ex.name
          if (actor.role === 'manager' && !app.manager) app.manager = actor.name
          this.pushHistory(app, 'expert_assigned', actor, `Назначен эксперт: ${ex.name}`)
          break
        }
        case 'sendToFsa':
          app.status = 'pending'
          if (actor.role === 'manager' && !app.manager) app.manager = actor.name
          this.pushHistory(app, 'fsa_sent', actor, 'Заявка отправлена на регистрацию в FSA')
          setTimeout(() => {
            app.fsaNumber = `ЕАЭС N RU Д-RU.РА01.В.${String(app.appNumber).padStart(5, '0')}/${String(new Date().getFullYear()).slice(2)}`
            this.pushHistory(app, 'fsa_registered', null, `FSA зарегистрировало заявку: ${app.fsaNumber}`)
            this.demoAudit(null, 'workflow.fsa_registered', app, `FSA зарегистрировало заявку: ${app.fsaNumber}`, 'success', 'workflow')
          }, 900)
          break
        case 'approve':
          app.status = 'approved'
          this.pushHistory(app, 'approved', actor, payload.comment ? `Заявка утверждена: ${payload.comment}` : 'Заявка утверждена')
          break
        case 'reject':
          app.status = 'rejected'
          app.rejectionReason = String(payload.reason).trim()
          this.pushHistory(app, 'rejected', actor, `Заявка отклонена: ${app.rejectionReason}`)
          break
        case 'issueCertificate':
          app.certificateNumber = `ЕАЭС RU С-RU.ПБ01.В.${String(app.appNumber).padStart(5, '0')}/${String(new Date().getFullYear()).slice(2)}`
          app.certificateUrl = `/certificates/${app.id}.pdf`
          app.status = 'completed'
          this.pushHistory(app, 'certificate', actor, `Выпущен сертификат ${app.certificateNumber}`)
          break
      }
      const extra = action === 'reject' ? `: ${payload.reason}` : action === 'assignExpert' ? `: ${app.expert}` : ''
      this.demoAudit(actor, `application.${action}`, app, `${ACTIONS[action]?.label || 'Изменение'} заявки ${label}${extra}`, 'success', source)
      return app
    },

    pushHistory(app, type, actor, message) {
      if (!Array.isArray(app.history)) app.history = []
      app.history.push({
        id: uid(),
        at: new Date().toISOString(),
        type,
        status: app.status,
        statusLabel: STATUS_LABELS[app.status],
        actor: actor ? (actor.impersonatedBy ? `${actor.name} (через ${actor.impersonatedBy.name})` : actor.name) : 'Система',
        actorRole: actor ? actor.role : 'system',
        message
      })
    },

    demoAudit(actor, action, app, message, result = 'success', source = 'api') {
      useAuditStore().log({
        actorId: actor?.id ?? 'system',
        actor: actor ? actor.name : 'Система',
        role: actor ? actor.role : 'system',
        impersonatedBy: actor?.impersonatedBy?.name || null,
        action,
        targetId: app?.id,
        target: app ? `№${app.appNumber}` : null,
        result,
        message,
        source
      })
    }
  }
})

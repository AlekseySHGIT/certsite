import { defineStore } from 'pinia'
import { ability } from '../casl-setup'
import { defineAbilitiesFor } from '../services/ability'
import { DEMO_USERS } from '../data/demoUsers'
import { isBackendMode } from '../services/mode'
import { backendApi } from '../services/backendApi'
import { useAuditStore } from './auditStore'

export const USER_ROLES = {
  GUEST: 'guest',
  CLIENT: 'client',
  MANAGER: 'manager',
  ADMIN: 'admin',
  EXPERT: 'expert',
  TESTER: 'tester'
}

const STORAGE_USER_KEY = 'user'
const STORAGE_TOKEN_KEY = 'auth_token'

// Demo users directory (25 accounts, password = e-mail). Used in demo mode only;
// in backend mode users live in PostgreSQL and authentication uses JWT.
const MOCK_USERS = DEMO_USERS

const STORAGE_IMPERSONATOR_KEY = 'impersonator'

const mapStoreRole = (user) => {
  const role = user?.role || 'guest'
  return role.startsWith('client_group_') ? 'client' : role
}

export const useAuthStore = defineStore('auth', {
  state: () => ({
    user: null,
    role: USER_ROLES.GUEST,
    token: null,
    isAuthenticated: false,
    loading: false,
    error: null,
    userApplications: [],
    assignedClients: [],
    users: MOCK_USERS.map(u => ({ ...u })),
    /** admin who is currently viewing the system as `user` (null otherwise) */
    impersonator: null
  }),

  getters: {
    isClient: (state) => state.role === USER_ROLES.CLIENT,
    isManager: (state) => state.role === USER_ROLES.MANAGER,
    isAdmin: (state) => state.role === USER_ROLES.ADMIN,
    isExpert: (state) => state.role === USER_ROLES.EXPERT,

    canApproveApplications: (state) => [USER_ROLES.ADMIN, USER_ROLES.MANAGER, USER_ROLES.EXPERT].includes(state.role),
    canEditApplications: (state) => [USER_ROLES.ADMIN, USER_ROLES.MANAGER, USER_ROLES.CLIENT, USER_ROLES.EXPERT].includes(state.role),
    canViewApplications: (state) => [USER_ROLES.ADMIN, USER_ROLES.MANAGER, USER_ROLES.CLIENT, USER_ROLES.EXPERT].includes(state.role),
    canSelfAssignApplications: (state) => state.role === USER_ROLES.EXPERT,
    canAssignApplications: (state) => state.role === USER_ROLES.ADMIN,
    canViewClientInfo: (state) => [USER_ROLES.MANAGER, USER_ROLES.ADMIN].includes(state.role),
    canManageUsers: (state) => state.role === USER_ROLES.ADMIN,

    getUserName: (state) => state.user?.name || 'Гость',
    /** who performs actions: used by business rules, history and audit */
    actor: (state) => state.user
      ? { id: state.user.id, name: state.user.name, role: state.role, ...(state.impersonator ? { impersonatedBy: { id: state.impersonator.id, name: state.impersonator.name } } : {}) }
      : null,
    isImpersonating: (state) => !!state.impersonator,
    /** the real (logged-in) role, even while an admin views the system as another user */
    realRole: (state) => state.impersonator ? 'admin' : state.role,
    userDisplayName: (state) => {
      if (!state.user) return ''
      return state.user.fullName || state.user.companyName || state.user.name || state.user.email || 'Пользователь'
    },
    getRecentApplications: (state) => state.userApplications.slice(0, 5),
    getAssignedClients: (state) => state.assignedClients,

    profileCompleteness: (state) => {
      if (!state.user) return 0
      const requiredFields = [
        'email', 'phone', 'inn', 'ogrn', 'legalAddress',
        'physicalAddress', 'bankDetails'
      ]
      const completedFields = requiredFields.filter(field => state.user[field]).length
      return Math.round((completedFields / requiredFields.length) * 100)
    }
  },

  actions: {
    setUser(user) {
      this.user = user
      this.role = mapStoreRole(user)
      this.isAuthenticated = !!user
      ability.update(defineAbilitiesFor(this.role).rules)
      if (user) {
        localStorage.setItem(STORAGE_USER_KEY, JSON.stringify(user))
      }
    },

    setToken(token) {
      this.token = token
      localStorage.setItem(STORAGE_TOKEN_KEY, token)
    },

    async login(emailOrCredentials, passwordArg) {
      // Supports both login(email, password) and login({ email, password })
      const email = typeof emailOrCredentials === 'object' && emailOrCredentials !== null
        ? emailOrCredentials.email
        : emailOrCredentials
      const password = typeof emailOrCredentials === 'object' && emailOrCredentials !== null
        ? emailOrCredentials.password
        : passwordArg

      this.loading = true
      this.error = null

      // Backend mode: JWT from the API (the server audits the login)
      if (isBackendMode()) {
        try {
          const user = await backendApi.login(email, password)
          this.impersonator = null
          localStorage.removeItem(STORAGE_IMPERSONATOR_KEY)
          this.setUser(user)
          this.assignedClients = user.assignedClients || []
          this.token = 'jwt'
          return true
        } catch (error) {
          this.error = error.message
          throw error
        } finally {
          this.loading = false
        }
      }

      const audit = useAuditStore()
      try {
        const found = this.users.find(u => u.email === email && u.password === password)
        if (found) {
          const { password: _pwd, ...user } = found
          this.impersonator = null
          localStorage.removeItem(STORAGE_IMPERSONATOR_KEY)
          this.setUser(user)
          this.assignedClients = found.assignedClients || []
          this.setToken(`mock_token_${found.id}`)
          audit.log({ actorId: user.id, actor: user.name, role: mapStoreRole(user), action: 'auth.login', message: `${user.name} вошёл в систему` })
          return true
        }

        // Demo fallback: any "email === password" pair logs in with a role inferred from the email
        if (email && password === email) {
          const role = email.includes('admin') ? USER_ROLES.ADMIN
            : email.includes('manager') ? USER_ROLES.MANAGER
            : email.includes('expert') ? USER_ROLES.EXPERT
            : USER_ROLES.CLIENT
          const user = {
            id: Date.now(),
            email,
            name: role === USER_ROLES.ADMIN ? 'Администратор Системы'
              : role === USER_ROLES.MANAGER ? 'Менеджер'
              : role === USER_ROLES.EXPERT ? 'Эксперт'
              : email,
            role
          }
          this.setUser(user)
          this.assignedClients = []
          this.setToken(`mock_token_${user.id}`)
          audit.log({ actorId: user.id, actor: user.name, role, action: 'auth.login', message: `${user.name} вошёл в систему` })
          return true
        }

        audit.log({ actor: email || '—', role: 'guest', action: 'auth.login_failed', result: 'failure', message: 'Неверный email или пароль' })
        throw new Error('Неверный email или пароль')
      } catch (error) {
        this.error = error.message
        throw error
      } finally {
        this.loading = false
      }
    },

    // Mock registration: stores the new user in the in-memory directory and logs in
    async register(data) {
      if (isBackendMode()) {
        const { passwordConfirm, agreeTerms, ...payload } = data
        const user = await backendApi.register(payload)
        this.setUser(user)
        this.token = 'jwt'
        return true
      }
      const email = (data.email || '').trim().toLowerCase()
      if (!email || !data.password) throw new Error('Укажите email и пароль')
      if (this.users.some(u => u.email.toLowerCase() === email)) {
        const err = new Error('Пользователь с таким email уже зарегистрирован')
        this.error = err.message
        throw err
      }
      const { passwordConfirm, agreeTerms, ...profile } = data
      const user = { ...profile, id: Date.now(), email, role: USER_ROLES.CLIENT }
      this.users.push(user)
      return this.login(email, data.password)
    },

    logout() {
      if (this.user) {
        if (isBackendMode()) {
          backendApi.logout()
        } else {
          const u = this.impersonator || this.user
          useAuditStore().log({ actorId: u.id, actor: u.name, role: this.impersonator ? 'admin' : this.role, action: 'auth.logout', message: `${u.name} вышел из системы` })
        }
      }
      this.impersonator = null
      localStorage.removeItem(STORAGE_IMPERSONATOR_KEY)
      this.user = null
      this.role = USER_ROLES.GUEST
      this.token = null
      this.isAuthenticated = false
      this.userApplications = []
      this.assignedClients = []
      this.error = null
      localStorage.removeItem(STORAGE_TOKEN_KEY)
      localStorage.removeItem(STORAGE_USER_KEY)
      ability.update(defineAbilitiesFor(USER_ROLES.GUEST).rules)
    },

    async checkAuth() {
      if (isBackendMode()) {
        const user = backendApi.currentUser()
        if (!user) {
          this.logout()
          return false
        }
        this.setUser(user)
        this.token = 'jwt'
        try {
          const me = await backendApi.me()
          this.impersonator = me.impersonatedBy ? { id: me.impersonatedBy.sub, name: me.impersonatedBy.name } : null
          this.setUser(me.user)
          return true
        } catch {
          this.logout()
          return false
        }
      }
      try {
        this.impersonator = JSON.parse(localStorage.getItem(STORAGE_IMPERSONATOR_KEY) || 'null')
      } catch {
        this.impersonator = null
      }
      const userData = localStorage.getItem(STORAGE_USER_KEY)
      if (userData) {
        try {
          const user = JSON.parse(userData)
          this.setUser(user)
          this.token = localStorage.getItem(STORAGE_TOKEN_KEY)
          this.assignedClients = user.assignedClients || []
          return true
        } catch (e) {
          console.error('Failed to parse user data from localStorage', e)
        }
      }
      this.logout()
      return false
    },

    async updateUserProfile(profileData) {
      this.loading = true
      this.error = null
      try {
        if (isBackendMode()) {
          const user = await backendApi.updateProfile(profileData)
          this.user = { ...this.user, ...user }
          return this.user
        }
        useAuditStore().log({ actorId: this.user?.id, actor: this.user?.name, role: this.role, action: 'profile.update', message: 'Профиль обновлён' })
        this.user = { ...this.user, ...profileData }
        localStorage.setItem(STORAGE_USER_KEY, JSON.stringify(this.user))
        return this.user
      } catch (error) {
        this.error = 'Ошибка при обновлении профиля'
        throw error
      } finally {
        this.loading = false
      }
    },

    addApplication(application) {
      this.userApplications.unshift(application)
    },

    updateApplication(id, updatedApplication) {
      const index = this.userApplications.findIndex(app => app.id === id)
      if (index !== -1) {
        this.userApplications[index] = { ...this.userApplications[index], ...updatedApplication }
      }
    },

    /**
     * Admin only: look at the portal through another user's eyes.
     * Backend mode issues a separate short-lived JWT with an `act` claim (RFC 8693);
     * demo mode swaps the user locally. Both are written to the audit journal.
     */
    async startImpersonation(target) {
      const admin = this.impersonator || (this.role === USER_ROLES.ADMIN ? this.user : null)
      if (!admin) throw new Error('Просмотр под другой ролью доступен только администратору')
      if (this.impersonator) await this.stopImpersonation()
      if (isBackendMode()) {
        const imp = await backendApi.impersonate({ userId: target.id, role: target.id ? undefined : target.role })
        this.impersonator = { id: imp.impersonatedBy.id, name: imp.impersonatedBy.name }
        this.user = imp.user
        this.role = mapStoreRole(imp.user)
        ability.update(defineAbilitiesFor(this.role).rules)
        return
      }
      const found = this.users.find(u => String(u.id) === String(target.id)) || this.users.find(u => mapStoreRole(u) === target.role)
      if (!found) throw new Error('Пользователь не найден')
      const { password: _p, ...user } = found
      this.impersonator = { id: admin.id, name: admin.name, user: admin }
      localStorage.setItem(STORAGE_IMPERSONATOR_KEY, JSON.stringify(this.impersonator))
      useAuditStore().log({ actorId: admin.id, actor: admin.name, role: 'admin', action: 'auth.impersonate', target: user.name, message: `${admin.name} смотрит систему глазами: ${user.name} (${mapStoreRole(user)})` })
      this.setUser(user)
    },

    async stopImpersonation() {
      if (!this.impersonator) return
      if (isBackendMode()) {
        await backendApi.endImpersonation()
        this.impersonator = null
        const me = backendApi.currentUser()
        if (me) this.setUser(me)
        return
      }
      const admin = this.impersonator
      useAuditStore().log({ actorId: admin.id, actor: admin.name, role: 'admin', action: 'auth.impersonate_end', target: this.user?.name, message: 'Возврат к своей учётной записи' })
      this.impersonator = null
      localStorage.removeItem(STORAGE_IMPERSONATOR_KEY)
      const original = admin.user || this.users.find(u => String(u.id) === String(admin.id))
      if (original) {
        const { password: _p, ...user } = original
        this.setUser(user)
      }
    },

    assignClientToManager(clientId) {
      if (this.role === 'manager' && !this.assignedClients.includes(clientId)) {
        this.assignedClients.push(clientId)
      }
    },

    removeClientFromManager(clientId) {
      if (this.role === 'manager') {
        this.assignedClients = this.assignedClients.filter(id => id !== clientId)
      }
    }
  }
})

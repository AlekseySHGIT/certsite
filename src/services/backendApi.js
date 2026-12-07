import { appMode } from './mode'

// JWT session for backend mode.
// Access token: kept in memory (and sessionStorage so a reload keeps the tab logged in).
// Refresh token: sessionStorage only — cleared when the tab is closed; rotated on every use.
const SESSION_KEY = 'certsite_session'
const IMPERSONATION_KEY = 'certsite_impersonation'

let session = readJson(SESSION_KEY)            // { accessToken, refreshToken, expiresAt, user }
let impersonation = readJson(IMPERSONATION_KEY) // { accessToken, expiresAt, user, impersonatedBy }
let refreshing = null

function readJson(key) {
  try { return JSON.parse(sessionStorage.getItem(key) || 'null') } catch { return null }
}
function writeJson(key, value) {
  try {
    if (value) sessionStorage.setItem(key, JSON.stringify(value))
    else sessionStorage.removeItem(key)
  } catch { /* ignore */ }
}

export class ApiError extends Error {
  constructor(status, message, body) {
    super(message)
    this.status = status
    this.body = body
  }
}

const onAuthLostHandlers = new Set()
export const onAuthLost = (fn) => { onAuthLostHandlers.add(fn); return () => onAuthLostHandlers.delete(fn) }

function saveSession(data) {
  session = data
    ? { accessToken: data.accessToken, refreshToken: data.refreshToken ?? session?.refreshToken, expiresAt: Date.now() + (data.expiresIn || 900) * 1000, user: data.user ?? session?.user }
    : null
  writeJson(SESSION_KEY, session)
}

export const getSession = () => session
export const getImpersonation = () => impersonation

async function refreshAccessToken() {
  if (!session?.refreshToken) throw new ApiError(401, 'Сессия истекла')
  if (!refreshing) {
    refreshing = (async () => {
      const res = await fetch(`${appMode.apiUrl}/auth/refresh`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ refreshToken: session.refreshToken })
      })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) {
        saveSession(null)
        impersonation = null
        writeJson(IMPERSONATION_KEY, null)
        onAuthLostHandlers.forEach((fn) => fn(body.message || 'Сессия истекла'))
        throw new ApiError(401, body.message || 'Сессия истекла, войдите снова', body)
      }
      saveSession(body)
    })().finally(() => { refreshing = null })
  }
  return refreshing
}

async function request(method, path, body, { auth = true, retry = true } = {}) {
  const headers = { 'content-type': 'application/json' }
  let token = null
  if (auth) {
    if (impersonation) {
      if (impersonation.expiresAt < Date.now()) {
        await endImpersonation()
        throw new ApiError(401, 'Время просмотра под другой ролью истекло')
      }
      token = impersonation.accessToken
    } else if (session) {
      if (session.expiresAt - Date.now() < 30_000) await refreshAccessToken()
      token = session.accessToken
    }
    if (token) headers.authorization = `Bearer ${token}`
  }
  let res
  try {
    res = await fetch(`${appMode.apiUrl}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
  } catch {
    throw new ApiError(0, `Backend недоступен (${appMode.apiUrl}). Проверьте, что контейнеры запущены.`)
  }
  if (res.status === 401 && auth && retry && session && !impersonation) {
    await refreshAccessToken()
    return request(method, path, body, { auth, retry: false })
  }
  const text = await res.text()
  let data = null
  try { data = text ? JSON.parse(text) : null } catch { data = { message: text } }
  if (!res.ok) throw new ApiError(res.status, data?.message || `Ошибка ${res.status}`, data)
  return data
}

export const backendApi = {
  // ---- auth
  async login(email, password) {
    const data = await request('POST', '/auth/login', { email, password }, { auth: false })
    impersonation = null
    writeJson(IMPERSONATION_KEY, null)
    saveSession(data)
    return data.user
  },
  async register(payload) {
    const data = await request('POST', '/auth/register', payload, { auth: false })
    saveSession(data)
    return data.user
  },
  async logout() {
    const rt = session?.refreshToken
    try {
      if (session) await request('POST', '/auth/logout', { refreshToken: rt }, { retry: false })
    } catch { /* ignore */ }
    saveSession(null)
    impersonation = null
    writeJson(IMPERSONATION_KEY, null)
  },
  async me() {
    return request('GET', '/auth/me')
  },
  hasSession: () => !!session?.refreshToken,
  currentUser: () => (impersonation ? impersonation.user : session?.user) ?? null,

  // ---- admin "view as"
  async impersonate({ userId, role }) {
    if (impersonation) await endImpersonation()
    const data = await request('POST', '/auth/impersonate', { userId, role })
    impersonation = { accessToken: data.accessToken, expiresAt: Date.now() + data.expiresIn * 1000, user: data.user, impersonatedBy: data.impersonatedBy }
    writeJson(IMPERSONATION_KEY, impersonation)
    return impersonation
  },
  endImpersonation: () => endImpersonation(),

  // ---- profile & users
  async updateProfile(profile) {
    const data = await request('PUT', '/profile', profile)
    if (session && !impersonation) saveSession({ ...session, expiresIn: (session.expiresAt - Date.now()) / 1000, user: data.user })
    return data.user
  },
  listUsers: (role) => request('GET', `/users${role ? `?role=${role}` : ''}`),

  // ---- applications (every change runs through a Temporal workflow on the server)
  listApplications: () => request('GET', '/applications'),
  getApplication: (id) => request('GET', `/applications/${id}`),
  createApplication: (data, submit = false) => request('POST', '/applications', { data, submit }),
  updateApplication: (id, data) => request('PUT', `/applications/${id}`, { data }),
  action: (id, action, payload = {}) => request('POST', `/applications/${id}/actions/${action}`, payload),

  // ---- Temporal UI deep link (admin): resolves an Update to its exact history event
  temporalLink: (workflowId, updateId) => request('GET', `/temporal/link?workflowId=${encodeURIComponent(workflowId)}${updateId ? `&updateId=${encodeURIComponent(updateId)}` : ''}`),

  // ---- audit & simulation
  audit: (params = {}) => {
    const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== ''))
    return request('GET', `/audit${q.toString() ? `?${q}` : ''}`)
  },
  startSimulation: (params) => request('POST', '/simulation', params),
  currentSimulation: () => request('GET', '/simulation/current'),
  stopSimulation: (id) => request('DELETE', `/simulation/${id}`)
}

async function endImpersonation() {
  if (!impersonation) return
  try {
    await fetch(`${appMode.apiUrl}/auth/impersonate/end`, { method: 'POST', headers: { authorization: `Bearer ${impersonation.accessToken}`, 'content-type': 'application/json' }, body: '{}' })
  } catch { /* audit only */ }
  impersonation = null
  writeJson(IMPERSONATION_KEY, null)
}

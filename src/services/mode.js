import { reactive } from 'vue'

// Where the site takes its data from:
//  - 'demo'    — everything runs in the browser (works on Vercel without a backend)
//  - 'backend' — REST API with JWT; all business logic runs in Temporal workflows
const STORAGE_KEY = 'certsite_mode'

const envMode = import.meta.env?.VITE_DEFAULT_MODE === 'backend' ? 'backend' : 'demo'
const envUrl = import.meta.env?.VITE_API_URL || 'http://localhost:8081/api'

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null')
    if (saved && (saved.mode === 'demo' || saved.mode === 'backend')) return saved
  } catch { /* storage unavailable */ }
  return null
}

const saved = load()

export const appMode = reactive({
  mode: saved?.mode || envMode,
  apiUrl: saved?.apiUrl || envUrl,
  /** unknown | checking | online | degraded | offline */
  status: 'unknown',
  health: null,
  lastError: ''
})

export const isBackendMode = () => appMode.mode === 'backend'

export function normalizeApiUrl(url) {
  let u = String(url || '').trim()
  if (!u) return envUrl
  u = u.replace(/\/+$/, '')
  if (!/\/api$/.test(u)) u += '/api'
  return u
}

export function setMode(mode, apiUrl) {
  appMode.mode = mode === 'backend' ? 'backend' : 'demo'
  if (apiUrl !== undefined) appMode.apiUrl = normalizeApiUrl(apiUrl)
  appMode.status = 'unknown'
  appMode.health = null
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ mode: appMode.mode, apiUrl: appMode.apiUrl }))
  } catch { /* ignore */ }
}

/** Pings /health of the configured (or given) backend. */
export async function checkBackend(url = appMode.apiUrl) {
  appMode.status = 'checking'
  const target = normalizeApiUrl(url)
  try {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), 5000)
    const res = await fetch(`${target}/health`, { signal: ctrl.signal })
    clearTimeout(timer)
    const body = await res.json()
    appMode.health = body
    appMode.status = body.status === 'ok' ? 'online' : 'degraded'
    appMode.lastError = ''
    return body
  } catch (e) {
    appMode.health = null
    appMode.status = 'offline'
    appMode.lastError = e?.name === 'AbortError' ? 'Нет ответа за 5 секунд' : 'Сервер недоступен'
    return null
  }
}

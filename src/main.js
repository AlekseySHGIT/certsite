import { createApp } from 'vue'
import { createPinia } from 'pinia'

// Vuetify
import 'vuetify/styles'
import { createVuetify } from 'vuetify'
import * as components from 'vuetify/components'
import * as directives from 'vuetify/directives'
import { aliases, mdi } from 'vuetify/iconsets/mdi'

// Icons
import '@mdi/font/css/materialdesignicons.css'
import './styles/material.css'

// Router
import router from './router'

// Components
import App from './App.vue'
import { setupCASL } from './casl-setup'

// CASL
import { Can } from '@casl/vue'

// Stores
import { useApplicationStore } from './stores/applicationStore'
import { useAuthStore } from './stores/auth'
import { resumeSimulationIfAny } from './composables/useSimulation'
import { isBackendMode } from './services/mode'

const DEMO_APPS_KEY = 'certsite_demo_applications'
function loadDemoApplications() {
  try {
    const list = JSON.parse(localStorage.getItem(DEMO_APPS_KEY) || 'null')
    return Array.isArray(list) && list.length ? list : null
  } catch {
    return null
  }
}
let saveTimer = null
function saveDemoApplications(list) {
  if (isBackendMode()) return
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    try { localStorage.setItem(DEMO_APPS_KEY, JSON.stringify(list.map(({ selected, ...a }) => a))) } catch { /* quota */ }
  }, 400)
}

// Material Design 3 (Google-style) palette
const md3Light = {
  dark: false,
  colors: {
    primary: '#0B57D0',
    'on-primary': '#FFFFFF',
    'primary-darken-1': '#0842A0',
    'primary-container': '#D3E3FD',
    'on-primary-container': '#041E49',
    secondary: '#00639B',
    'on-secondary': '#FFFFFF',
    'secondary-container': '#C2E7FF',
    'on-secondary-container': '#001D35',
    accent: '#7C4DFF',
    error: '#B3261E',
    info: '#0B57D0',
    success: '#146C2E',
    warning: '#B06000',
    background: '#F8FAFD',
    surface: '#FFFFFF',
    'on-surface': '#1F1F1F',
    'on-surface-variant': '#444746',
    'surface-container-lowest': '#FFFFFF',
    'surface-container-low': '#F0F4F9',
    'surface-container': '#E9EEF6',
    'surface-container-high': '#E1E5EA',
    'surface-variant': '#E1E3E1',
    outline: '#747775',
    'outline-variant': '#C4C7C5',
    'inverse-surface': '#303030',
    'on-inverse-surface': '#F2F2F2'
  },
  variables: {
    'border-color': '#1F1F1F',
    'medium-emphasis-opacity': 0.7,
    'hover-opacity': 0.08,
    'focus-opacity': 0.12
  }
}

const fieldDefaults = {
  color: 'primary',
  rounded: 'lg',
  density: 'comfortable',
  hideDetails: 'auto'
}

const vuetify = createVuetify({
  components,
  directives,
  icons: {
    defaultSet: 'mdi',
    aliases,
    sets: {
      mdi,
    },
  },
  defaults: {
    global: { ripple: true },
    VCard: { rounded: 'xl' },
    VBtn: { rounded: 'pill' },
    VChip: { rounded: 'lg' },
    VTextField: { ...fieldDefaults, variant: 'outlined' },
    VTextarea: { ...fieldDefaults, variant: 'outlined' },
    VSelect: { ...fieldDefaults, variant: 'outlined', menuProps: { contentClass: 'md3-menu' } },
    VAutocomplete: { ...fieldDefaults, variant: 'outlined' },
    VCombobox: { ...fieldDefaults, variant: 'outlined' },
    VFileInput: { ...fieldDefaults, variant: 'outlined' },
    VCheckbox: { color: 'primary' },
    VCheckboxBtn: { color: 'primary' },
    VRadioGroup: { color: 'primary' },
    VSwitch: { color: 'primary', inset: true },
    VTabs: { color: 'primary', showArrows: true },
    VDialog: { maxWidth: 560 },
    VSnackbar: { rounded: 'lg' },
    VAlert: { rounded: 'lg' },
  },
  theme: {
    defaultTheme: 'md3Light',
    themes: {
      md3Light,
      light: md3Light,
    },
  },
})

const pinia = createPinia()
const app = createApp(App)
app.use(pinia)
app.use(router)
app.use(vuetify)

// Register Can component globally
app.component(Can.name, Can)

setupCASL(app)

// Initialize data from API
const initializeData = async () => {
  // Get store instances
  const applicationStore = useApplicationStore()
  const authStore = useAuthStore()

  // Restore session from localStorage (if any)
  await authStore.checkAuth()

  // Load applications (mock data in demo mode, the API in backend mode)
  const savedDemo = !isBackendMode() && loadDemoApplications()
  if (savedDemo) applicationStore.setApplications(savedDemo)
  else await applicationStore.loadApplicationsFromApi()
  // demo mode keeps its data across page reloads (localStorage)
  applicationStore.$subscribe(() => saveDemoApplications(applicationStore.applications), { detached: true })
  await resumeSimulationIfAny()
  
  console.log('Application initialized with data from API')
}

// Mount and then initialize data
app.mount('#app')
initializeData().catch(error => {
  console.error('Failed to initialize application data:', error)
})

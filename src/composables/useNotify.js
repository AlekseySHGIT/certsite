import { reactive } from 'vue'

// Global Material-style snackbar state (replaces browser alert()).
export const notifyState = reactive({
  show: false,
  text: '',
  color: 'inverse-surface',
  icon: null,
  timeout: 3500
})

const presets = {
  success: { color: 'success', icon: 'mdi-check-circle' },
  error: { color: 'error', icon: 'mdi-alert-circle' },
  info: { color: 'inverse-surface', icon: 'mdi-information' },
  warning: { color: 'warning', icon: 'mdi-alert' }
}

export function notify(text, type = 'info', timeout = 3500) {
  const preset = presets[type] || presets.info
  notifyState.show = false
  // re-open on next tick so consecutive messages restart the timer
  setTimeout(() => {
    Object.assign(notifyState, { text, timeout, ...preset, show: true })
  }, 0)
}

export function useNotify() {
  return {
    notify,
    success: (t) => notify(t, 'success'),
    error: (t) => notify(t, 'error', 6000),
    info: (t) => notify(t, 'info'),
    warning: (t) => notify(t, 'warning')
  }
}

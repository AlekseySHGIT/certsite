<template>
  <v-btn
    variant="tonal"
    :color="backend ? (appMode.status === 'offline' ? 'error' : 'success') : 'secondary'"
    class="mode-btn"
    :title="backend ? `Backend: ${appMode.apiUrl}` : 'Демо-режим: данные хранятся в браузере'"
    @click="open = true"
  >
    <span class="mode-dot" :class="dotClass"></span>
    <span class="d-none d-sm-inline">{{ backend ? 'Backend' : 'Демо' }}</span>
  </v-btn>

  <v-dialog v-model="open" max-width="560">
    <v-card>
      <v-card-item class="pt-5 px-6">
        <v-card-title>Режим работы сайта</v-card-title>
        <v-card-subtitle class="text-wrap">Переключатель источника данных. При смене режима выполняется выход из учётной записи.</v-card-subtitle>
      </v-card-item>
      <v-card-text class="px-6">
        <div class="mode-options">
          <button type="button" class="mode-option" :class="{ active: draftMode === 'demo' }" @click="draftMode = 'demo'">
            <v-icon color="secondary">mdi-web</v-icon>
            <div>
              <div class="mode-option__title">Демо</div>
              <div class="mode-option__text">Всё работает в браузере. Подходит для показа на Vercel без сервера.</div>
            </div>
          </button>
          <button type="button" class="mode-option" :class="{ active: draftMode === 'backend' }" @click="draftMode = 'backend'">
            <v-icon color="success">mdi-server-network</v-icon>
            <div>
              <div class="mode-option__title">Backend</div>
              <div class="mode-option__text">REST API с JWT, бизнес-логика в Temporal, данные в PostgreSQL (docker compose).</div>
            </div>
          </button>
        </div>

        <div v-if="draftMode === 'demo' && !backend" class="d-flex align-center flex-wrap ga-2 mt-4">
          <v-btn variant="tonal" color="error" size="small" prepend-icon="mdi-restore" @click="resetDemo">Сбросить демо-данные</v-btn>
          <span class="text-caption text-medium-emphasis">Заявки и журнал запросов вернутся к исходному состоянию</span>
        </div>

        <template v-if="draftMode === 'backend'">
          <v-text-field
            id="backend-url"
            v-model="draftUrl"
            label="Адрес API"
            placeholder="http://localhost:8081/api"
            prepend-inner-icon="mdi-link-variant"
            class="mt-4"
            hint="Для сайта в Docker (localhost:3000) — /api. Для Vercel — адрес вашего сервера."
            persistent-hint
          />
          <div class="d-flex align-center flex-wrap ga-2 mt-3">
            <v-btn variant="tonal" size="small" prepend-icon="mdi-lan-check" :loading="appMode.status === 'checking'" @click="check">Проверить подключение</v-btn>
            <template v-if="appMode.health">
              <v-chip size="small" :color="appMode.health.database === 'ok' ? 'success' : 'error'" variant="tonal" prepend-icon="mdi-database">PostgreSQL</v-chip>
              <v-chip size="small" :color="appMode.health.temporal === 'ok' ? 'success' : 'error'" variant="tonal" prepend-icon="mdi-timeline-clock">Temporal</v-chip>
            </template>
            <v-chip v-else-if="appMode.status === 'offline'" size="small" color="error" variant="tonal" prepend-icon="mdi-lan-disconnect">{{ appMode.lastError }}</v-chip>
          </div>
        </template>
      </v-card-text>
      <v-card-actions class="px-6 pb-4">
        <v-spacer />
        <v-btn variant="text" @click="open = false">Отмена</v-btn>
        <v-btn color="primary" variant="flat" @click="apply">Применить</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { appMode, checkBackend, normalizeApiUrl, setMode } from '@/services/mode'
import { useAuthStore } from '@/stores/auth'
import { useApplicationStore } from '@/stores/applicationStore'
import { api } from '@/services/api'
import { notify } from '@/composables/useNotify'
import { useAuditStore } from '@/stores/auditStore'

const router = useRouter()
const authStore = useAuthStore()
const applicationStore = useApplicationStore()

const open = ref(false)
const backend = computed(() => appMode.mode === 'backend')
const draftMode = ref(appMode.mode)
const draftUrl = ref(appMode.apiUrl)
const dotClass = computed(() => {
  if (!backend.value) return 'demo'
  return { online: 'ok', degraded: 'warn', offline: 'err', checking: 'warn' }[appMode.status] || 'warn'
})

watch(open, (v) => {
  if (v) {
    draftMode.value = appMode.mode
    draftUrl.value = appMode.apiUrl
  }
})

const check = () => checkBackend(normalizeApiUrl(draftUrl.value))

async function apply() {
  const changed = draftMode.value !== appMode.mode || normalizeApiUrl(draftUrl.value) !== appMode.apiUrl
  if (!changed) {
    open.value = false
    return
  }
  if (draftMode.value === 'backend') {
    const h = await checkBackend(normalizeApiUrl(draftUrl.value))
    if (!h) {
      notify(`Backend недоступен: ${appMode.lastError}. Запустите docker compose или проверьте адрес.`, 'error')
      return
    }
  }
  authStore.logout()
  setMode(draftMode.value, draftUrl.value)
  if (draftMode.value === 'demo') applicationStore.setApplications(await api.getApplications())
  else applicationStore.setApplications([])
  if (draftMode.value === 'backend') checkBackend()
  open.value = false
  notify(draftMode.value === 'backend' ? 'Режим Backend: войдите под учётной записью из PostgreSQL' : 'Демо-режим включён', 'success')
  router.push('/login')
}

async function resetDemo() {
  try { localStorage.removeItem('certsite_demo_applications') } catch { /* ignore */ }
  useAuditStore().clear()
  applicationStore.setApplications(await api.getApplications())
  open.value = false
  notify('Демо-данные сброшены', 'success')
}

onMounted(() => {
  if (backend.value) checkBackend()
})
</script>

<style scoped>
.mode-btn { gap: 6px; }
.mode-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  display: inline-block;
  margin-right: 6px;
}
.mode-dot.ok { background: #1e8e3e; box-shadow: 0 0 0 3px rgba(30, 142, 62, .2); }
.mode-dot.warn { background: #f9ab00; }
.mode-dot.err { background: #d93025; }
.mode-dot.demo { background: #5f6368; }
.mode-options {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 12px;
}
.mode-option {
  display: flex;
  gap: 12px;
  align-items: flex-start;
  text-align: left;
  padding: 14px;
  border-radius: 16px;
  border: 1px solid rgb(var(--v-theme-outline-variant));
  background: rgb(var(--v-theme-surface));
  cursor: pointer;
  font: inherit;
  color: inherit;
}
.mode-option:focus-visible { outline: 2px solid rgb(var(--v-theme-primary)); outline-offset: 2px; }
.mode-option.active {
  border-color: rgb(var(--v-theme-primary));
  background: rgb(var(--v-theme-primary-container));
}
.mode-option__title { font-weight: 500; margin-bottom: 2px; }
.mode-option__text { font-size: 13px; color: rgb(var(--v-theme-on-surface-variant)); line-height: 1.4; }
</style>

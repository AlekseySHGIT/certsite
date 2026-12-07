<template>
  <div class="audit-page">
    <section class="audit-head">
      <div class="audit-head__text">
        <h1 class="text-h5 mb-1">Журнал запросов</h1>
        <p class="text-body-2 text-medium-emphasis mb-0">
          Все действия пользователей и системы: входы, создание заявок, принятие, отклонение, выпуск сертификатов.
          <template v-if="backend">Данные — из PostgreSQL (таблица <code>audit_log</code>), обновляются автоматически.</template>
          <template v-else>Демо-режим: журнал хранится в этом браузере.</template>
        </p>
      </div>
      <div class="d-flex ga-2 flex-wrap">
        <v-btn v-if="canSimulate" color="primary" variant="tonal" prepend-icon="mdi-account-group" @click="openSimulationDialog">Эмуляция</v-btn>
        <v-btn variant="text" prepend-icon="mdi-refresh" :loading="loading" @click="load">Обновить</v-btn>
      </div>
    </section>

    <!-- summary -->
    <div class="audit-summary">
      <div v-for="c in summary" :key="c.label" class="summary-card" :class="c.tone">
        <v-icon size="20">{{ c.icon }}</v-icon>
        <div>
          <div class="summary-card__value">{{ c.value }}</div>
          <div class="summary-card__label">{{ c.label }}</div>
        </div>
      </div>
    </div>

    <!-- filters -->
    <div class="audit-filters">
      <v-text-field id="audit-search" v-model="search" placeholder="Поиск: пользователь, заявка, текст" prepend-inner-icon="mdi-magnify" variant="solo-filled" flat rounded="pill" hide-details clearable class="audit-filters__search" />
      <v-select id="audit-category" v-model="category" :items="categories" item-title="title" item-value="value" label="Тип действия" hide-details density="comfortable" class="audit-filters__select" />
      <v-select id="audit-result" v-model="result" :items="results" item-title="title" item-value="value" label="Результат" hide-details density="comfortable" class="audit-filters__select" />
      <v-select id="audit-source" v-model="source" :items="sources" item-title="title" item-value="value" label="Источник" hide-details density="comfortable" class="audit-filters__select" />
      <v-switch id="audit-live" v-model="live" color="primary" label="Автообновление" hide-details density="compact" inset />
    </div>

    <v-alert v-if="error" type="error" variant="tonal" class="mb-3">{{ error }}</v-alert>

    <v-card variant="flat" rounded="xl" class="audit-card">
      <div class="audit-table-wrap">
        <table class="audit-table">
          <thead>
            <tr>
              <th>Время</th>
              <th>Пользователь</th>
              <th>Действие</th>
              <th>Объект</th>
              <th>Подробности</th>
              <th>Источник</th>
              <th v-if="isAdmin">Temporal</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="e in filtered" :key="e.id" :class="{ failed: e.result === 'failure', fresh: freshIds.has(e.id) }">
              <td class="nowrap tabular">
                <div>{{ fmtTime(e.at) }}</div>
                <div class="muted">{{ fmtDate(e.at) }}</div>
              </td>
              <td>
                <div class="user-cell">
                  <v-avatar size="28" :color="roleColor(e.role)" variant="tonal"><v-icon size="16">{{ roleIcon(e.role) }}</v-icon></v-avatar>
                  <div class="min0">
                    <div class="strong">{{ e.actor || '—' }}</div>
                    <div class="muted">{{ roleName(e.role) }}<template v-if="e.impersonatedBy"> · через {{ e.impersonatedBy }}</template></div>
                  </div>
                </div>
              </td>
              <td>
                <v-chip size="small" :color="actionColor(e)" variant="tonal" :prepend-icon="actionIcon(e.action)">{{ e.actionLabel }}</v-chip>
                <div v-if="e.result === 'failure'" class="fail-label">отказано</div>
              </td>
              <td class="nowrap">{{ e.target || '—' }}</td>
              <td class="msg">{{ e.message }}<div v-if="e.ip" class="muted">IP {{ e.ip }}</div></td>
              <td><v-chip size="x-small" variant="outlined" :color="sourceColor(e.source)">{{ sourceName(e.source) }}</v-chip></td>
              <td v-if="isAdmin" class="nowrap">
                <v-btn
                  v-if="e.workflowId"
                  size="small"
                  variant="tonal"
                  color="secondary"
                  prepend-icon="mdi-open-in-new"
                  :loading="opening === e.id"
                  :title="`Открыть операцию в Temporal UI (${e.workflowId})`"
                  @click="openTemporal(e)"
                >
                  Открыть
                </v-btn>
                <span v-else class="muted">—</span>
              </td>
            </tr>
            <tr v-if="!filtered.length">
              <td :colspan="isAdmin ? 7 : 6" class="empty">
                <v-icon size="40" class="mb-2">mdi-text-box-search-outline</v-icon>
                <div>Записей нет. Войдите под разными пользователями или запустите эмуляцию.</div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </v-card>
    <div class="text-caption text-medium-emphasis mt-2">Показано {{ filtered.length }} из {{ entries.length }} последних записей</div>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { appMode } from '@/services/mode'
import { backendApi } from '@/services/backendApi'
import { useAuditStore } from '@/stores/auditStore'
import { useAuthStore } from '@/stores/auth'
import { ROLE_NAMES } from '@/data/demoUsers'
import { openSimulationDialog } from '@/composables/useSimulation'

const auditStore = useAuditStore()
const authStore = useAuthStore()
const backend = computed(() => appMode.mode === 'backend')
const canSimulate = computed(() => ['admin', 'manager'].includes(authStore.role))
const isAdmin = computed(() => authStore.role === 'admin' && !authStore.isImpersonating)
const opening = ref(null)

/** Opens the exact Temporal history event of the operation (the Update it was executed by). */
async function openTemporal(e) {
  if (!backend.value) return
  // open the tab synchronously (popup blockers), then point it at the resolved event
  const tab = window.open('', '_blank')
  opening.value = e.id
  try {
    const { url } = await backendApi.temporalLink(e.workflowId, e.updateId)
    if (tab) tab.location.href = url
    else window.location.href = url
  } catch (err) {
    if (tab) tab.location.href = e.temporalUrl
    else error.value = err.message
  } finally {
    opening.value = null
  }
}

const serverEntries = ref([])
const loading = ref(false)
const error = ref('')
const live = ref(true)
const search = ref('')
const category = ref('all')
const result = ref('all')
const source = ref('all')
const freshIds = ref(new Set())
let timer = null

const categories = [
  { title: 'Все действия', value: 'all' },
  { title: 'Входы и выходы', value: 'auth' },
  { title: 'Создание и изменение', value: 'create' },
  { title: 'Принятие в работу', value: 'take' },
  { title: 'Утверждение', value: 'approve' },
  { title: 'Отклонение', value: 'reject' },
  { title: 'FSA и сертификаты', value: 'fsa' },
  { title: 'Эмуляция', value: 'simulation' }
]
const results = [
  { title: 'Любой', value: 'all' },
  { title: 'Успешно', value: 'success' },
  { title: 'Отказано', value: 'failure' }
]
const sources = [
  { title: 'Все источники', value: 'all' },
  { title: 'Пользователи', value: 'api' },
  { title: 'Эмуляция', value: 'simulation' },
  { title: 'Temporal (система)', value: 'workflow' }
]

const entries = computed(() => (backend.value ? serverEntries.value : auditStore.entries))

const matchesCategory = (a) => {
  switch (category.value) {
    case 'auth': return a.startsWith('auth.')
    case 'create': return ['application.create', 'application.edit', 'application.submit'].includes(a)
    case 'take': return ['application.takeInWork', 'application.assignExpert'].includes(a)
    case 'approve': return a === 'application.approve'
    case 'reject': return a === 'application.reject'
    case 'fsa': return ['application.sendToFsa', 'application.issueCertificate', 'workflow.fsa_registered', 'workflow.invoice'].includes(a)
    case 'simulation': return a.startsWith('simulation.')
    default: return true
  }
}

const filtered = computed(() => {
  const q = (search.value || '').toLowerCase().trim()
  return entries.value.filter((e) =>
    matchesCategory(e.action) &&
    (result.value === 'all' || e.result === result.value) &&
    (source.value === 'all' || e.source === source.value) &&
    (!q || [e.actor, e.message, e.target, e.actionLabel].some((v) => String(v || '').toLowerCase().includes(q)))
  )
})

const summary = computed(() => {
  const list = entries.value
  const count = (fn) => list.filter(fn).length
  const users = new Set(list.filter((e) => e.action === 'auth.login').map((e) => e.actor))
  return [
    { label: 'входов', value: count((e) => e.action === 'auth.login'), icon: 'mdi-login', tone: 'blue' },
    { label: 'пользователей', value: users.size, icon: 'mdi-account-multiple', tone: 'blue' },
    { label: 'принято в работу', value: count((e) => ['application.takeInWork', 'application.assignExpert'].includes(e.action) && e.result === 'success'), icon: 'mdi-account-check', tone: 'blue' },
    { label: 'утверждено', value: count((e) => e.action === 'application.approve' && e.result === 'success'), icon: 'mdi-check-decagram', tone: 'green' },
    { label: 'отклонено', value: count((e) => e.action === 'application.reject' && e.result === 'success'), icon: 'mdi-close-octagon', tone: 'red' },
    { label: 'отказов в доступе', value: count((e) => e.result === 'failure'), icon: 'mdi-shield-alert', tone: 'amber' }
  ]
})

async function load() {
  if (!backend.value) return
  loading.value = true
  try {
    const before = new Set(serverEntries.value.map((e) => e.id))
    const list = await backendApi.audit({ limit: 500 })
    if (before.size) freshIds.value = new Set(list.filter((e) => !before.has(e.id)).map((e) => e.id))
    serverEntries.value = list
    error.value = ''
  } catch (e) {
    error.value = e.message
  } finally {
    loading.value = false
  }
}

function schedule() {
  clearInterval(timer)
  timer = null
  if (live.value && backend.value) timer = setInterval(load, 2500)
}

watch([live, backend], schedule)
watch(() => auditStore.entries.length, (n, o) => {
  if (!backend.value && n > o) freshIds.value = new Set(auditStore.entries.slice(0, n - o).map((e) => e.id))
})
onMounted(() => { load(); schedule() })
onBeforeUnmount(() => clearInterval(timer))

const roleName = (r) => ROLE_NAMES[r] || r || '—'
const roleIcon = (r) => ({ admin: 'mdi-shield-account', manager: 'mdi-account-tie', expert: 'mdi-account-hard-hat', client: 'mdi-domain', system: 'mdi-cog' })[r] || 'mdi-account-question'
const roleColor = (r) => ({ admin: 'error', manager: 'info', expert: 'warning', client: 'primary', system: 'secondary' })[r] || 'grey'
const actionIcon = (a) => ({
  'auth.login': 'mdi-login', 'auth.logout': 'mdi-logout', 'auth.login_failed': 'mdi-lock-alert', 'auth.impersonate': 'mdi-account-eye',
  'application.create': 'mdi-file-plus', 'application.edit': 'mdi-pencil', 'application.submit': 'mdi-send', 'application.takeInWork': 'mdi-account-check',
  'application.assignExpert': 'mdi-account-plus', 'application.sendToFsa': 'mdi-bank-transfer-out', 'application.approve': 'mdi-check-decagram',
  'application.reject': 'mdi-close-octagon', 'application.issueCertificate': 'mdi-certificate', 'workflow.fsa_registered': 'mdi-bank-check',
  'workflow.invoice': 'mdi-receipt-text', 'simulation.start': 'mdi-play', 'simulation.stop': 'mdi-stop'
})[a] || 'mdi-circle-small'
const actionColor = (e) => {
  if (e.result === 'failure') return 'error'
  if (e.action === 'application.reject') return 'error'
  if (['application.approve', 'application.issueCertificate', 'workflow.fsa_registered'].includes(e.action)) return 'success'
  if (e.action.startsWith('auth.')) return 'secondary'
  return 'primary'
}
const sourceName = (s) => ({ api: 'Пользователь', simulation: 'Эмуляция', workflow: 'Temporal', ui: 'Пользователь' })[s] || s
const sourceColor = (s) => ({ simulation: 'info', workflow: 'secondary' })[s] || 'primary'
const fmtTime = (iso) => new Date(iso).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
const fmtDate = (iso) => new Date(iso).toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric' })
</script>

<style scoped>
.audit-page { max-width: 1400px; margin: 0 auto; }
.audit-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 16px;
}
.audit-head__text { flex: 1 1 420px; min-width: 0; }
.audit-summary {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
  gap: 10px;
  margin-bottom: 16px;
}
.summary-card {
  display: flex;
  gap: 10px;
  align-items: center;
  padding: 12px 14px;
  border-radius: 16px;
  background: rgb(var(--v-theme-surface));
  border: 1px solid rgb(var(--v-theme-outline-variant));
}
.summary-card.blue .v-icon { color: rgb(var(--v-theme-primary)); }
.summary-card.green .v-icon { color: rgb(var(--v-theme-success)); }
.summary-card.red .v-icon { color: rgb(var(--v-theme-error)); }
.summary-card.amber .v-icon { color: rgb(var(--v-theme-warning)); }
.summary-card__value { font-size: 22px; font-weight: 500; line-height: 1.1; font-variant-numeric: tabular-nums; }
.summary-card__label { font-size: 12px; color: rgb(var(--v-theme-on-surface-variant)); }
.audit-filters {
  display: flex;
  flex-wrap: wrap;
  gap: 10px 12px;
  align-items: center;
  margin-bottom: 12px;
}
.audit-filters__search { flex: 1 1 260px; max-width: 420px; }
.audit-filters__select { flex: 0 1 200px; min-width: 170px; }
.audit-card { border: 1px solid rgb(var(--v-theme-outline-variant)); background: rgb(var(--v-theme-surface)); overflow: hidden; }
.audit-table-wrap { overflow-x: auto; }
.audit-table { width: 100%; border-collapse: collapse; font-size: 13.5px; min-width: 860px; }
.audit-table th {
  text-align: left;
  font-weight: 500;
  font-size: 12px;
  letter-spacing: .3px;
  color: rgb(var(--v-theme-on-surface-variant));
  padding: 12px 14px;
  background: rgb(var(--v-theme-surface-container-low));
  position: sticky;
  top: 0;
  white-space: nowrap;
}
.audit-table td {
  padding: 10px 14px;
  border-top: 1px solid rgb(var(--v-theme-outline-variant));
  vertical-align: top;
}
.audit-table tr.failed td { background: rgba(var(--v-theme-error), .04); }
.audit-table tr.fresh td { animation: fresh 2.5s ease-out; }
@keyframes fresh { from { background: rgba(var(--v-theme-primary), .12); } to { background: transparent; } }
@media (prefers-reduced-motion: reduce) { .audit-table tr.fresh td { animation: none; } }
.nowrap { white-space: nowrap; }
.tabular { font-variant-numeric: tabular-nums; }
.muted { font-size: 12px; color: rgb(var(--v-theme-on-surface-variant)); }
.strong { font-weight: 500; }
.min0 { min-width: 0; }
.user-cell { display: flex; gap: 10px; align-items: flex-start; min-width: 180px; }
.msg { min-width: 260px; overflow-wrap: anywhere; }
.fail-label { font-size: 11px; color: rgb(var(--v-theme-error)); margin-top: 2px; }
.empty { text-align: center; padding: 40px 16px !important; color: rgb(var(--v-theme-on-surface-variant)); }
code { font-size: 12px; background: rgb(var(--v-theme-surface-container)); padding: 1px 5px; border-radius: 4px; }
</style>

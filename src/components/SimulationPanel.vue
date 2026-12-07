<template>
  <!-- Start dialog -->
  <v-dialog v-model="dialog" max-width="520">
    <v-card>
      <v-card-item class="pt-5 px-6">
        <template #prepend>
          <v-avatar color="primary-container" rounded="lg"><v-icon color="primary">mdi-account-group</v-icon></v-avatar>
        </template>
        <v-card-title>Эмуляция работы портала</v-card-title>
        <v-card-subtitle class="text-wrap">
          {{ backend ? 'Сценарий выполняется в Temporal: каждый шаг — настоящий запрос к API под JWT пользователя.' : 'Демо-режим: сценарий выполняется в браузере по тем же правилам.' }}
        </v-card-subtitle>
      </v-card-item>
      <v-card-text class="px-6">
        <div class="text-body-2 mb-1">Участников: <b>{{ participants }}</b></div>
        <v-slider v-model="participants" :min="6" :max="100" :step="1" color="primary" hide-details thumb-label class="mb-2" />
        <div class="d-flex flex-wrap ga-2 mb-4">
          <v-chip size="small" variant="tonal" color="primary" prepend-icon="mdi-domain">Клиентов: {{ split.clients }}</v-chip>
          <v-chip size="small" variant="tonal" color="warning" prepend-icon="mdi-account-hard-hat">Экспертов: {{ split.experts }}</v-chip>
          <v-chip size="small" variant="tonal" color="info" prepend-icon="mdi-account-tie">Менеджеров: {{ split.managers }}</v-chip>
        </div>

        <div class="text-body-2 mb-1">Скорость</div>
        <v-btn-toggle v-model="speed" mandatory color="primary" variant="outlined" divided density="comfortable" class="mb-4">
          <v-btn value="fast">Быстро</v-btn>
          <v-btn value="normal">Нормально</v-btn>
          <v-btn value="slow">Медленно</v-btn>
        </v-btn-toggle>

        <div class="text-body-2 mb-1">Доля отклонений экспертом: <b>{{ Math.round(rejectRate * 100) }}%</b></div>
        <v-slider v-model="rejectRate" :min="0" :max="0.6" :step="0.05" color="error" hide-details />
        <v-alert v-if="simulation.error" type="error" variant="tonal" density="compact" class="mt-3">{{ simulation.error }}</v-alert>
      </v-card-text>
      <v-card-actions class="px-6 pb-4">
        <v-spacer />
        <v-btn variant="text" @click="dialog = false">Отмена</v-btn>
        <v-btn color="primary" variant="flat" prepend-icon="mdi-play" :loading="starting" @click="start">Запустить</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>

  <!-- Live panel -->
  <v-card v-if="simulation.panelOpen && s" class="sim-panel" rounded="xl" elevation="8">
    <div class="sim-panel__head">
      <v-icon :class="{ spin: running }" color="primary">{{ running ? 'mdi-autorenew' : statusIcon }}</v-icon>
      <div class="sim-panel__title">
        <div class="text-subtitle-2">Эмуляция · {{ statusText }}</div>
        <div class="text-caption text-medium-emphasis">{{ s.params.participants }} пользователей · {{ backend ? 'Temporal' : 'в браузере' }}</div>
      </div>
      <v-btn icon size="small" variant="text" :title="collapsed ? 'Развернуть' : 'Свернуть'" @click="collapsed = !collapsed">
        <v-icon>{{ collapsed ? 'mdi-chevron-up' : 'mdi-chevron-down' }}</v-icon>
      </v-btn>
      <v-btn icon size="small" variant="text" title="Скрыть" @click="simulation.panelOpen = false"><v-icon>mdi-close</v-icon></v-btn>
    </div>
    <template v-if="!collapsed">
      <div class="sim-stats">
        <div v-for="st in statsList" :key="st.key" class="sim-stat">
          <div class="sim-stat__value">{{ s.stats[st.key] }}</div>
          <div class="sim-stat__label">{{ st.label }}</div>
        </div>
      </div>
      <div class="sim-log">
        <div v-for="(e, i) in lastLog" :key="i" class="sim-log__row">
          <v-icon size="14" :color="e.ok ? 'success' : 'error'">{{ e.ok ? 'mdi-check-circle' : 'mdi-alert-circle' }}</v-icon>
          <span class="sim-log__time">{{ fmtTime(e.at) }}</span>
          <span class="sim-log__text"><b>{{ e.user }}</b> · {{ e.action }}{{ e.app ? ' ' + e.app : '' }} — {{ e.message }}</span>
        </div>
        <div v-if="!lastLog.length" class="text-caption text-medium-emphasis pa-2">Пользователи входят в систему…</div>
      </div>
      <div class="d-flex ga-2 pa-3 pt-2 flex-wrap">
        <v-btn v-if="running" color="error" variant="tonal" size="small" prepend-icon="mdi-stop" @click="stop">Остановить</v-btn>
        <v-btn v-else color="primary" variant="tonal" size="small" prepend-icon="mdi-replay" @click="dialog = true">Запустить снова</v-btn>
        <v-btn variant="text" size="small" prepend-icon="mdi-format-list-text" to="/requests">Журнал запросов</v-btn>
      </div>
    </template>
  </v-card>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { simulation, startSimulation, stopSimulation } from '@/composables/useSimulation'
import { appMode } from '@/services/mode'
import { notify } from '@/composables/useNotify'

const dialog = computed({ get: () => simulation.dialogOpen, set: (v) => { simulation.dialogOpen = v } })

const participants = ref(25)
const speed = ref('normal')
const rejectRate = ref(0.2)
const starting = ref(false)
const collapsed = ref(false)

const backend = computed(() => appMode.mode === 'backend')
const s = computed(() => simulation.state)
const running = computed(() => s.value?.status === 'running')
const split = computed(() => {
  const experts = Math.max(1, Math.round((participants.value * 20) / 100))
  const managers = Math.max(1, Math.round((participants.value * 12) / 100))
  return { experts, managers, clients: Math.max(1, participants.value - experts - managers) }
})
const statusText = computed(() => ({ running: 'идёт', completed: 'завершена', cancelled: 'остановлена', failed: 'ошибка' })[s.value?.status] || '')
const statusIcon = computed(() => ({ completed: 'mdi-check-circle', cancelled: 'mdi-stop-circle', failed: 'mdi-alert-circle' })[s.value?.status] || 'mdi-account-group')
const statsList = [
  { key: 'logins', label: 'входов' },
  { key: 'created', label: 'создано' },
  { key: 'taken', label: 'в работе' },
  { key: 'rejected', label: 'отклонено' },
  { key: 'approved', label: 'утверждено' },
  { key: 'completed', label: 'сертификатов' }
]
const lastLog = computed(() => (s.value?.log || []).slice(-8).reverse())
const fmtTime = (iso) => new Date(iso).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', second: '2-digit' })

async function start() {
  starting.value = true
  try {
    const stepDelayMs = { fast: 800, normal: 2500, slow: 5000 }[speed.value]
    await startSimulation({ participants: participants.value, stepDelayMs, rejectRate: rejectRate.value })
    dialog.value = false
    collapsed.value = false
    notify('Эмуляция запущена: пользователи начинают работу', 'success')
  } catch (e) {
    simulation.error = e.message
  } finally {
    starting.value = false
  }
}

async function stop() {
  try {
    await stopSimulation()
    notify('Эмуляция остановлена', 'info')
  } catch (e) {
    notify(e.message, 'error')
  }
}

watch(() => s.value?.status, (st, prev) => {
  if (prev === 'running' && st === 'completed') {
    notify('Эмуляция завершена', 'success')
    collapsed.value = true // free the screen, results stay one click away
  }
})
</script>

<style scoped>
.sim-panel {
  position: fixed;
  right: 16px;
  bottom: 16px;
  width: min(420px, calc(100vw - 32px));
  z-index: 1500;
  background: rgb(var(--v-theme-surface));
  border: 1px solid rgb(var(--v-theme-outline-variant));
}
.sim-panel__head {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 8px 8px 16px;
}
.sim-panel__title { flex: 1; min-width: 0; }
.sim-stats {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 6px;
  padding: 0 12px 8px;
}
.sim-stat {
  background: rgb(var(--v-theme-surface-container-low));
  border-radius: 12px;
  padding: 8px 10px;
}
.sim-stat__value { font-size: 20px; font-weight: 500; font-variant-numeric: tabular-nums; }
.sim-stat__label { font-size: 12px; color: rgb(var(--v-theme-on-surface-variant)); }
.sim-log {
  max-height: 210px;
  overflow-y: auto;
  margin: 0 12px;
  border-radius: 12px;
  background: rgb(var(--v-theme-surface-container-low));
  padding: 4px 0;
}
.sim-log__row {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  padding: 4px 10px;
  font-size: 12.5px;
  line-height: 1.35;
}
.sim-log__time { color: rgb(var(--v-theme-on-surface-variant)); font-variant-numeric: tabular-nums; flex-shrink: 0; }
.sim-log__text { min-width: 0; overflow-wrap: anywhere; }
.spin { animation: spin 1.2s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .spin { animation: none; } }
</style>

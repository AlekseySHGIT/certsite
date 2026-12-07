<template>
  <v-dialog v-model="model" max-width="720" scrollable>
    <v-card>
      <v-card-item class="pt-5 px-6">
        <template #prepend>
          <v-avatar color="primary-container" rounded="lg"><v-icon color="primary">mdi-timeline-clock-outline</v-icon></v-avatar>
        </template>
        <v-card-title class="text-wrap">История заявки №{{ details?.appNumber ?? '…' }}</v-card-title>
        <v-card-subtitle class="text-wrap">{{ details?.title }}</v-card-subtitle>
      </v-card-item>

      <v-card-text class="px-6">
        <v-progress-linear v-if="loading" indeterminate color="primary" class="mb-3" />
        <v-alert v-if="error" type="error" variant="tonal" density="compact">{{ error }}</v-alert>

        <template v-if="details">
          <div class="facts">
            <div class="fact"><span>Статус</span><v-chip size="small" :color="statusColor(details.status)" variant="tonal">{{ statusLabel(details.status) }}</v-chip></div>
            <div class="fact"><span>Процесс</span><b>{{ workflowLabel }}</b></div>
            <div v-if="details.invoiceNumber" class="fact"><span>Счёт</span><b>{{ details.invoiceNumber }}</b></div>
            <div v-if="details.fsaNumber" class="fact"><span>Рег. номер FSA</span><b>{{ details.fsaNumber }}</b></div>
            <div v-if="details.certificateNumber" class="fact"><span>Сертификат</span><b>{{ details.certificateNumber }}</b></div>
            <div v-if="details.rejectionReason" class="fact"><span>Причина отклонения</span><b>{{ details.rejectionReason }}</b></div>
          </div>

          <v-timeline density="compact" side="end" align="start" truncate-line="both" class="mt-4">
            <v-timeline-item
              v-for="h in history"
              :key="h.id"
              :dot-color="dotColor(h)"
              size="small"
              :icon="iconFor(h.type)"
            >
              <div class="tl-row">
                <div class="tl-main">
                  <div class="tl-message">{{ h.message }}</div>
                  <div class="tl-meta">
                    {{ fmt(h.at) }} · {{ h.actor }}<template v-if="h.actorRole && h.actorRole !== 'system'"> ({{ roleName(h.actorRole) }})</template>
                  </div>
                </div>
                <!-- admin: jump to this operation in Temporal UI -->
                <template v-if="isAdmin">
                  <v-btn
                    v-if="h.temporalUrl"
                    :href="h.temporalUrl"
                    target="_blank"
                    rel="noopener"
                    size="small"
                    variant="tonal"
                    color="secondary"
                    prepend-icon="mdi-open-in-new"
                    class="tl-temporal"
                    :title="`Событие в Temporal UI${h.updateId ? ' · Update ' + h.updateId : ''}`"
                  >
                    Temporal
                  </v-btn>
                  <v-btn
                    v-else
                    size="small"
                    variant="text"
                    prepend-icon="mdi-open-in-new"
                    class="tl-temporal"
                    disabled
                    :title="backend ? 'Ссылка недоступна' : 'Переход в Temporal доступен в режиме Backend'"
                  >
                    Temporal
                  </v-btn>
                </template>
              </div>
            </v-timeline-item>
          </v-timeline>
          <div v-if="!history.length" class="text-body-2 text-medium-emphasis">Событий пока нет.</div>
        </template>
      </v-card-text>

      <v-card-actions class="px-6 pb-4">
        <v-btn
          v-if="isAdmin && details?.workflow?.temporalUrl"
          :href="details.workflow.temporalUrl"
          target="_blank"
          rel="noopener"
          variant="tonal"
          color="secondary"
          prepend-icon="mdi-timeline-clock"
          :title="details.workflow.id"
        >
          Процесс в Temporal
        </v-btn>
        <v-chip v-else-if="details?.workflow?.id && backend" size="small" variant="text" prepend-icon="mdi-identifier" class="text-truncate" style="max-width: 60%">{{ details.workflow.id }}</v-chip>
        <v-spacer />
        <v-btn variant="text" prepend-icon="mdi-refresh" :loading="loading" @click="load">Обновить</v-btn>
        <v-btn color="primary" variant="flat" @click="model = false">Закрыть</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { useApplicationStore } from '@/stores/applicationStore'
import { STATUS_LABELS } from '@/domain/workflowRules'
import { ROLE_NAMES } from '@/data/demoUsers'
import { appMode } from '@/services/mode'
import { useAuthStore } from '@/stores/auth'

const props = defineProps({ modelValue: Boolean, applicationId: { type: [String, Number], default: null } })
const emit = defineEmits(['update:modelValue'])
const model = computed({ get: () => props.modelValue, set: (v) => emit('update:modelValue', v) })

const store = useApplicationStore()
const details = ref(null)
const loading = ref(false)
const error = ref('')
const backend = computed(() => appMode.mode === 'backend')
const authStore = useAuthStore()
// the real administrator (not while viewing the system as another user)
const isAdmin = computed(() => authStore.role === 'admin' && !authStore.isImpersonating)

const history = computed(() => [...(details.value?.history || [])].reverse())
const workflowLabel = computed(() => {
  const st = details.value?.workflow?.status
  const base = backend.value ? 'Temporal: ' : 'Демо: '
  return base + ({ RUNNING: 'выполняется', COMPLETED: 'завершён', FAILED: 'ошибка', TERMINATED: 'прерван', CANCELED: 'отменён' }[st] || 'нет данных')
})

const statusLabel = (s) => STATUS_LABELS[s] || s
const statusColor = (s) => ({ draft: 'grey', in_progress: 'info', pending: 'warning', approved: 'success', completed: 'success', rejected: 'error' })[s] || 'grey'
const roleName = (r) => ROLE_NAMES[r] || r
const fmt = (iso) => new Date(iso).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
const iconFor = (t) => ({
  created: 'mdi-file-plus', edited: 'mdi-pencil', submitted: 'mdi-send', invoice: 'mdi-receipt-text',
  expert_assigned: 'mdi-account-check', fsa_sent: 'mdi-bank-transfer-out', fsa_registered: 'mdi-bank-check',
  approved: 'mdi-check-decagram', rejected: 'mdi-close-octagon', certificate: 'mdi-certificate', reminder: 'mdi-bell-ring', note: 'mdi-information'
})[t] || 'mdi-circle-small'
const dotColor = (h) => h.type === 'rejected' ? 'error' : ['approved', 'certificate', 'fsa_registered'].includes(h.type) ? 'success' : h.actorRole === 'system' ? 'secondary' : 'primary'

async function load() {
  if (!props.applicationId) return
  loading.value = true
  error.value = ''
  try {
    details.value = await store.loadDetails(props.applicationId)
  } catch (e) {
    error.value = e.message
  } finally {
    loading.value = false
  }
}

watch(() => [props.modelValue, props.applicationId], ([open]) => {
  if (open) {
    details.value = null
    load()
  }
})
</script>

<style scoped>
.facts {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 8px;
}
.fact {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 10px 12px;
  border-radius: 12px;
  background: rgb(var(--v-theme-surface-container-low));
  font-size: 13px;
  min-width: 0;
}
.fact span { color: rgb(var(--v-theme-on-surface-variant)); font-size: 12px; }
.fact b { font-weight: 500; overflow-wrap: anywhere; }
.v-timeline :deep(.v-timeline-item__body) { width: 100%; justify-self: stretch; }
.tl-row { width: 100%; padding-bottom: 6px; display: flex; gap: 12px; align-items: flex-start; }
.tl-main { flex: 1 1 auto; min-width: 0; }
.tl-temporal { flex-shrink: 0; }
.tl-message { font-size: 14px; line-height: 1.4; overflow-wrap: anywhere; }
.tl-meta { font-size: 12px; color: rgb(var(--v-theme-on-surface-variant)); margin-top: 2px; }
</style>

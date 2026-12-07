<template>
  <v-container fluid class="pa-0 application-list-view">
    <v-tabs
      v-model="activeTab"
      bg-color="white"
      color="primary"
      align-tabs="start"
      height="48"
      class="application-tabs"
    >
      <v-tab value="all" class="text-none">«Все»</v-tab>
      <v-tab value="light" class="text-none">«Легкая промышленность»</v-tab>
      <v-tab value="heavy" class="text-none">«Тяжелая промышленность»</v-tab>
      <v-tab value="rejection" class="text-none">«Отказное письмо»</v-tab>
      <v-tab value="manual" class="text-none">«Руководства по эксплуатации»</v-tab>
      <v-tab value="passport" class="text-none">«Паспорт продукции»</v-tab>
      <v-tab value="safety" class="text-none">«Обоснование безопасности»</v-tab>
      <v-tab value="tu" class="text-none">«ТУ»</v-tab>
    </v-tabs>

    <v-container fluid class="pa-4">
      <!-- Actions Bar -->
      <div class="actions-bar mb-4">
        <div class="actions-bar__left">
          <v-text-field
            v-model="searchQuery"
            prepend-inner-icon="mdi-magnify"
            placeholder="Поиск по заявкам"
            variant="solo-filled"
            flat
            rounded="pill"
            density="comfortable"
            hide-details
            clearable
            class="actions-bar__search"
          ></v-text-field>
          <v-btn
            variant="tonal"
            :prepend-icon="sortOrder === 'desc' ? 'mdi-sort-clock-descending' : 'mdi-sort-clock-ascending'"
            @click="toggleSortOrder"
          >
            {{ sortOrder === 'desc' ? 'Сначала новые' : 'Сначала старые' }}
          </v-btn>
        </div>

        <div class="actions-bar__right">
          <v-btn
            color="success"
            variant="tonal"
            prepend-icon="mdi-file-export"
            @click="exportSelected"
            :disabled="!selectedApplications.length"
          >
            Экспорт выбранных ({{ selectedApplications.length }})
          </v-btn>

          <!-- Send to FSA Button - only for managers and admins -->
          <v-btn
            v-if="authStore.canApproveApplications"
            color="info"
            variant="tonal"
            prepend-icon="mdi-send"
            @click="sendToFSA"
            :disabled="!selectedApplications.length"
          >
            Отправить в FSA
          </v-btn>

          <v-btn
            v-if="canSimulate"
            variant="tonal"
            color="primary"
            prepend-icon="mdi-account-group"
            @click="openSimulationDialog"
          >
            Эмуляция
          </v-btn>

          <v-btn
            v-if="backendMode"
            variant="text"
            icon="mdi-refresh"
            title="Обновить"
            :loading="refreshing"
            @click="refresh"
          ></v-btn>

          <!-- Create Application Button -->
          <v-btn
            v-if="canCreate"
            color="primary"
            variant="flat"
            prepend-icon="mdi-plus"
            @click="createApplication"
          >
            Создать заявку
          </v-btn>
        </div>
      </div>

      <!-- Application Cards -->
      <div class="application-list">
        <v-card
          v-for="application in filteredApplications"
          :key="application.id"
          class="app-card mb-3"
          :class="`status-${application.status || 'draft'}`"
          elevation="0"
          rounded="lg"
        >
          <div class="d-flex">
            <!-- Checkbox column -->
            <div class="checkbox-column d-flex align-center justify-center">
              <v-checkbox
                v-model="application.selected"
                @change="updateSelectedApplications"
                hide-details
                density="compact"
              ></v-checkbox>
            </div>

            <!-- Main content -->
            <div class="flex-grow-1" style="min-width: 0">
              <!-- Card header -->
              <div class="app-card-header pa-4 pb-3">
                <div class="app-card-header__main">
                  <div class="app-meta">
                    <span class="app-number">№ {{ application.appNumber || application.id }}</span>
                    <v-icon size="13" class="mx-1">mdi-calendar-clock</v-icon>
                    {{ application.date }} {{ application.time }}
                    <span class="mx-1">·</span>
                    <span>{{ getApplicationTypeName(application.type) }}</span>
                  </div>
                  <div
                    class="app-title"
                    @click="editApplication(application.id)"
                  >
                    {{ getDisplayTitle(application) }}
                  </div>
                  <div class="app-client">
                    <v-icon size="15" class="mr-1">mdi-domain</v-icon>
                    {{ application.client || application.applicant || '—' }}
                  </div>
                </div>
                <v-chip
                  :color="getStatusColor(application.status)"
                  variant="tonal"
                  size="small"
                  class="status-chip font-weight-bold"
                >
                  {{ getStatusText(application.status) }}
                </v-chip>
              </div>

              <!-- Info grid -->
              <div class="app-info mx-4 mb-2">
                <div class="info-item">
                  <span class="info-label">ИНН</span>
                  <span class="info-value">{{ application.inn || '—' }}</span>
                </div>
                <div class="info-item">
                  <span class="info-label">Стоимость</span>
                  <span class="info-value">{{ application.cost ? application.cost + ' ₽' : '—' }}</span>
                </div>
                <div class="info-item">
                  <span class="info-label">Телефон</span>
                  <span class="info-value">{{ application.phone || '—' }}</span>
                </div>
                <div class="info-item">
                  <span class="info-label">Email</span>
                  <span class="info-value">{{ application.email || '—' }}</span>
                </div>
                <div class="info-item">
                  <span class="info-label">Менеджер</span>
                  <span class="info-value" :class="{ 'unassigned': !application.manager || application.manager === 'Не закреплен' }">
                    <v-icon size="14" class="mr-1">mdi-account-tie</v-icon>
                    {{ application.manager || 'Не закреплен' }}
                  </span>
                </div>
                <div class="info-item">
                  <span class="info-label">Эксперт</span>
                  <span class="info-value" :class="{ 'unassigned': !application.expert || application.expert === 'Не закреплен' }">
                    <v-icon size="14" class="mr-1">mdi-account-hard-hat</v-icon>
                    {{ application.expert || 'Не закреплен' }}
                  </span>
                </div>
              </div>

              <div v-if="application.invoiceNumber || application.fsaNumber || application.certificateNumber || application.rejectionReason" class="doc-row mx-4 mb-2">
                <v-chip v-if="application.invoiceNumber" size="x-small" variant="tonal" prepend-icon="mdi-receipt-text">Счёт {{ application.invoiceNumber }}</v-chip>
                <v-chip v-if="application.fsaNumber" size="x-small" variant="tonal" color="info" prepend-icon="mdi-bank-check">{{ application.fsaNumber }}</v-chip>
                <v-chip v-if="application.certificateNumber" size="x-small" variant="tonal" color="success" prepend-icon="mdi-certificate">{{ application.certificateNumber }}</v-chip>
                <v-chip v-if="application.status === 'rejected' && application.rejectionReason" size="x-small" variant="tonal" color="error" prepend-icon="mdi-alert">{{ application.rejectionReason }}</v-chip>
              </div>

              <v-divider></v-divider>

              <!-- Attachments + actions -->
              <v-card-actions class="px-4 py-2">
                <label :for="`attachment-input-${application.id}`" class="attach-link">
                  <v-icon size="16" class="mr-1">mdi-paperclip</v-icon>
                  Прикрепить счет
                </label>
                <input
                  type="file"
                  :id="`attachment-input-${application.id}`"
                  class="d-none"
                  accept=".docx,.pdf,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                  @change="onAttachmentChange($event, application)"
                />
                <v-chip
                  v-for="(file, i) in (application.attachments || [])"
                  :key="i"
                  size="x-small"
                  variant="tonal"
                  color="primary"
                  class="ml-2"
                  prepend-icon="mdi-file"
                >
                  {{ file.name }}
                </v-chip>

                <v-spacer></v-spacer>

                <!-- Edit (allowed by the same business rules as in Temporal) -->
                <v-btn
                  v-if="actionsOf(application).includes('edit')"
                  prepend-icon="mdi-pencil"
                  variant="tonal"
                  color="primary"
                  size="small"
                  density="comfortable"
                  @click="editApplication(application.id)"
                >
                  Редактировать
                </v-btn>

                <!-- Lifecycle actions available to the current role in the current status -->
                <v-btn
                  v-for="act in workflowActionsOf(application)"
                  :key="act"
                  :prepend-icon="ACTIONS[act].icon"
                  :color="ACTIONS[act].color"
                  :variant="act === primaryAction(application) ? 'flat' : 'tonal'"
                  size="small"
                  class="ml-2"
                  density="comfortable"
                  :loading="busyKey === `${application.id}:${act}`"
                  @click="runAction(application, act)"
                >
                  {{ ACTIONS[act].label }}
                </v-btn>

                <v-btn
                  prepend-icon="mdi-timeline-clock-outline"
                  variant="text"
                  size="small"
                  class="ml-2"
                  density="comfortable"
                  @click="openHistory(application)"
                >
                  История
                </v-btn>

                <!-- Download invoice button -->
                <v-btn
                  prepend-icon="mdi-microsoft-word"
                  variant="tonal"
                  color="primary"
                  size="small"
                  class="ml-2"
                  density="comfortable"
                  @click="() => downloadInvoice(application, 'docx')"
                >
                  Счет
                </v-btn>

              </v-card-actions>
            </div>
          </div>
        </v-card>

        <!-- Empty state -->
        <v-card
          v-if="!filteredApplications.length"
          class="empty-state pa-10 text-center"
          elevation="0"
          rounded="lg"
          border
        >
          <v-icon size="56" color="grey-lighten-1" class="mb-3">mdi-inbox-outline</v-icon>
          <div class="text-h6 mb-1">Заявки не найдены</div>
          <div class="text-body-2 text-medium-emphasis mb-4">
            Попробуйте изменить параметры поиска или создайте новую заявку
          </div>
          <div class="d-flex justify-center flex-wrap ga-2">
            <v-btn v-if="canCreate" color="primary" prepend-icon="mdi-plus" @click="createApplication">
              Создать заявку
            </v-btn>
            <v-btn v-if="canSimulate" variant="tonal" color="primary" prepend-icon="mdi-account-group" @click="openSimulationDialog">
              Запустить эмуляцию
            </v-btn>
          </div>
        </v-card>
      </div>
    </v-container>

    <!-- Assign expert dialog (admin) -->
    <v-dialog v-model="showAssignDialog" max-width="480">
      <v-card>
        <v-card-title class="text-h6">
          Назначить эксперта
        </v-card-title>
        <v-card-text>
          <div class="text-body-2 mb-4">
            Заявка №{{ currentApplication?.appNumber || currentApplication?.id }}
          </div>
          <v-select
            id="assign-expert-select"
            v-model="selectedExpert"
            :items="experts"
            item-title="name"
            item-value="id"
            label="Эксперт"
            return-object
            hide-details
          >
            <template #item="{ props: itemProps, item }">
              <v-list-item v-bind="itemProps" :subtitle="item.raw.specialization || item.raw.email"></v-list-item>
            </template>
          </v-select>
        </v-card-text>
        <v-card-actions>
          <v-spacer></v-spacer>
          <v-btn variant="text" @click="showAssignDialog = false">Отмена</v-btn>
          <v-btn
            color="primary"
            variant="flat"
            :disabled="!selectedExpert"
            :loading="!!busyKey"
            @click="assignExpert"
          >
            Назначить
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- Reject dialog -->
    <v-dialog v-model="rejectDialog" max-width="480">
      <v-card>
        <v-card-title class="pt-4 px-6">Отклонить заявку №{{ currentApplication?.appNumber }}</v-card-title>
        <v-card-text class="px-6">
          <v-textarea id="reject-reason" v-model="rejectReason" label="Причина отклонения" rows="3" auto-grow autofocus
            hint="Клиент увидит причину и сможет исправить заявку" persistent-hint />
          <div class="d-flex flex-wrap ga-2 mt-3">
            <v-chip v-for="r in rejectTemplates" :key="r" size="small" variant="outlined" @click="rejectReason = r">{{ r }}</v-chip>
          </div>
        </v-card-text>
        <v-card-actions class="px-6 pb-4">
          <v-spacer />
          <v-btn variant="text" @click="rejectDialog = false">Отмена</v-btn>
          <v-btn color="error" variant="flat" :disabled="rejectReason.trim().length < 3" :loading="!!busyKey" @click="confirmReject">Отклонить</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <ApplicationHistoryDialog v-model="historyDialog" :application-id="historyId" />
  </v-container>
</template>

<script setup>
import { ref, computed, onMounted, onBeforeUnmount, watch } from 'vue'
import { useRouter } from 'vue-router'
import { downloadInvoice } from '@/utils/invoiceGenerator'
import { useAuthStore } from '../stores/auth'
import { useApplicationStore } from '@/stores/applicationStore'
import { Document, Packer, Paragraph, TextRun, AlignmentType } from 'docx'
import { saveAs } from 'file-saver'
import { ability } from '../casl-setup'
import { notify } from '@/composables/useNotify'
import { ACTIONS } from '@/domain/workflowRules'
import { DEMO_USERS, baseRole } from '@/data/demoUsers'
import { appMode } from '@/services/mode'
import { backendApi } from '@/services/backendApi'
import { openSimulationDialog, simulation } from '@/composables/useSimulation'
import ApplicationHistoryDialog from '@/components/ApplicationHistoryDialog.vue'

const router = useRouter()
const authStore = useAuthStore()
const applicationStore = useApplicationStore()
const canCreate = computed(() => authStore.role && ability.can('create', 'Application'))

// Reactive state
const activeTab = ref('all')
const selectedApplications = ref([])
const applications = computed(() => applicationStore.visibleApplications)
const searchQuery = ref('')
const sortOrder = ref('desc')

// Expert assignment dialog (admin)
const showAssignDialog = ref(false)
const currentApplication = ref(null)
const selectedExpert = ref(null)
const experts = ref(DEMO_USERS.filter(u => baseRole(u.role) === 'expert'))
const backendMode = computed(() => appMode.mode === 'backend')
const canSimulate = computed(() => ['admin', 'manager'].includes(authStore.role))
const busyKey = ref(null)
const refreshing = ref(false)
const rejectDialog = ref(false)
const rejectReason = ref('')
const rejectTemplates = ['Не приложена выписка из ЕГРЮЛ', 'Неверно указан код ТН ВЭД', 'Нет протокола испытаний', 'Не совпадает адрес производства']
const historyDialog = ref(false)
const historyId = ref(null)

// Application statuses
const ApplicationStatus = {
  PENDING: 'pending',
  APPROVED: 'approved',
  REJECTED: 'rejected',
  COMPLETED: 'completed',
  DRAFT: 'draft',
  IN_PROGRESS: 'in_progress'
}

// Application type names
const applicationTypeMap = {
  '1': 'Легкая промышленность',
  '2': 'Тяжелая промышленность',
  '3': 'Отказное письмо',
  '4': 'Руководства по эксплуатации',
  '5': 'Паспорт продукции',
  '6': 'Обоснование безопасности',
  '7': 'ТУ',
  '8': 'Декларация соответствия',
  '9': 'Сертификация'
}

const filteredApplications = computed(() => {
  let filtered = applications.value

  // Filter by search query
  if (searchQuery.value) {
    const query = searchQuery.value.toLowerCase().trim()

    filtered = filtered.filter(app => {
      // Explicitly check each important field
      const fieldsToSearch = {
        inn: app.inn,
        email: app.email,
        title: app.title,
        applicant: app.applicant,
        phone: app.phone,
        appNumber: app.appNumber,
        manager: app.manager,
        status: app.status,
        regNumber: app.regNumber,
        legalAddress: app.legalAddress,
        actualAddress: app.actualAddress,
        directorName: app.directorName,
        productName: app.productName,
        manufacturerName: app.manufacturerName,
        client: app.client,
        expert: app.expert,
        date: app.date,
        typeName: applicationTypeMap[app.type],
        statusText: getStatusText(app.status)
      }

      // Check each field
      for (const value of Object.values(fieldsToSearch)) {
        if (value && String(value).toLowerCase().includes(query)) {
          return true
        }
      }

      // Check regulations
      if (app.regulations?.some(reg => String(reg?.name ?? reg).toLowerCase().includes(query))) {
        return true
      }

      return false
    })
  }

  // Filter by active tab
  if (activeTab.value !== 'all') {
    // Map tab values to numeric type codes
    const typeCodeMap = {
      'light': '1',
      'heavy': '2',
      'rejection': '3',
      'manual': '4',
      'passport': '5',
      'safety': '6',
      'tu': '7'
    };
    
    const typeCode = typeCodeMap[activeTab.value];
    filtered = filtered.filter(app => app.type === typeCode);
  }

  // Sort by date
  filtered = [...filtered].sort((a, b) => {
    const dateA = new Date(a.date.split('.').reverse().join('-') + ' ' + a.time)
    const dateB = new Date(b.date.split('.').reverse().join('-') + ' ' + b.time)
    return sortOrder.value === 'desc' ? dateB - dateA : dateA - dateB
  })

  return filtered
})

const toggleSortOrder = () => {
  sortOrder.value = sortOrder.value === 'desc' ? 'asc' : 'desc'
}

// Methods
const getApplicationTypeName = (typeCode) => {
  return applicationTypeMap[typeCode] || `Тип ${typeCode}`
}

const getStatusColor = (status) => {
  switch (status) {
    case ApplicationStatus.PENDING: return 'warning'
    case ApplicationStatus.APPROVED: return 'success'
    case ApplicationStatus.REJECTED: return 'error'
    case ApplicationStatus.COMPLETED: return 'success'
    case ApplicationStatus.DRAFT: return 'grey'
    case ApplicationStatus.IN_PROGRESS: return 'info'
    default: return 'grey'
  }
}

const getStatusText = (status) => {
  switch (status) {
    case ApplicationStatus.PENDING: return 'На утверждении'
    case ApplicationStatus.APPROVED: return 'Подтверждена'
    case ApplicationStatus.REJECTED: return 'Отклонена'
    case ApplicationStatus.COMPLETED: return 'Выполнена'
    case ApplicationStatus.DRAFT: return 'Черновик'
    case ApplicationStatus.IN_PROGRESS: return 'В работе'
    default: return 'Статус не определен'
  }
}

const updateSelectedApplications = () => {
  selectedApplications.value = applicationStore.applications.filter(app => app.selected)
}

const createApplication = () => {
  router.push('/application/create')
}

const editApplication = (id) => {
  // Try different ways to find the application
  let application = applicationStore.getApplication(id)

  if (!application) {
    // If not found by the getter, try direct search
    application = applicationStore.applications.find(app =>
      app.id === id ||
      (typeof app.id === 'number' && app.id === parseInt(id)) ||
      app.uuid === id
    )
  }

  if (application) {
    // Always use ID for consistency
    router.push(`/application/${id}/edit`)
  } else {
    console.error('Application not found with ID:', id)
    notify('Не удалось найти заявку для редактирования', 'error')
  }
}

const actionsOf = (application) => applicationStore.actionsFor(application)
const workflowActionsOf = (application) => actionsOf(application).filter(a => a !== 'edit')
const primaryAction = (application) => {
  const acts = workflowActionsOf(application)
  return ['issueCertificate', 'approve', 'takeInWork', 'submit', 'sendToFsa'].find(a => acts.includes(a))
}

async function runAction(application, action) {
  currentApplication.value = application
  if (action === 'assignExpert') {
    selectedExpert.value = null
    if (backendMode.value) {
      try {
        experts.value = await backendApi.listUsers('expert')
      } catch (e) {
        notify(e.message, 'error')
        return
      }
    }
    showAssignDialog.value = true
    return
  }
  if (action === 'reject') {
    rejectReason.value = ''
    rejectDialog.value = true
    return
  }
  await execute(application, action, action === 'approve' ? { comment: '' } : {})
}

async function execute(application, action, payload) {
  busyKey.value = `${application.id}:${action}`
  try {
    const updated = await applicationStore.performAction(application.id, action, payload)
    const labels = {
      submit: 'отправлена в работу', takeInWork: 'взята в работу', assignExpert: `назначен эксперт ${updated.expert}`,
      sendToFsa: 'отправлена в FSA', approve: 'утверждена', reject: 'отклонена', issueCertificate: `выпущен сертификат ${updated.certificateNumber || ''}`
    }
    notify(`Заявка №${updated.appNumber}: ${labels[action]}`, action === 'reject' ? 'warning' : 'success')
    return updated
  } catch (e) {
    notify(e.message, 'error')
  } finally {
    busyKey.value = null
  }
}

const assignExpert = async () => {
  if (!currentApplication.value || !selectedExpert.value) return
  const ok = await execute(currentApplication.value, 'assignExpert', { expertId: selectedExpert.value.id })
  if (ok) {
    showAssignDialog.value = false
    selectedExpert.value = null
  }
}

async function confirmReject() {
  const ok = await execute(currentApplication.value, 'reject', { reason: rejectReason.value.trim() })
  if (ok) rejectDialog.value = false
}

function openHistory(application) {
  historyId.value = application.id
  historyDialog.value = true
}

async function refresh() {
  refreshing.value = true
  try {
    await applicationStore.refresh()
  } catch (e) {
    notify(e.message, 'error')
  } finally {
    refreshing.value = false
  }
}

const sendToFSA = async () => {
  if (!selectedApplications.value.length) {
    notify('Выберите хотя бы одну заявку для отправки.', 'warning')
    return
  }
  let ok = 0
  const errors = []
  for (const app of selectedApplications.value) {
    try {
      await applicationStore.performAction(app.id, 'sendToFsa')
      ok++
    } catch (e) {
      errors.push(`№${app.appNumber}: ${e.message}`)
    }
  }
  if (ok) notify(`Отправлено в FSA: ${ok}`, 'success')
  if (errors.length) notify(errors.join('; '), 'error')
  updateSelectedApplications()
}

const exportSelected = async () => {
  if (!selectedApplications.value.length) {
    notify('Выберите хотя бы одну заявку для экспорта.', 'warning')
    return
  }

  try {
    for (const application of selectedApplications.value) {
      const doc = new Document({
        sections: [{
          properties: {},
          children: [
            new Paragraph({
              alignment: AlignmentType.CENTER,
              spacing: { before: 200, after: 200 },
              children: [
                new TextRun({
                  text: "ЕВРАЗИЙСКИЙ ЭКОНОМИЧЕСКИЙ СОЮЗ",
                  bold: true,
                  size: 32
                })
              ]
            })
          ]
        }]
      })

      const blob = await Packer.toBlob(doc)
      const fileName = `declaration_${application.id || Date.now()}.docx`
      await saveAs(blob, fileName)
    }
  } catch (error) {
    console.error('Error in export process:', error)
    notify('Ошибка при экспорте документов: ' + error.message, 'error')
  }
}

// --- Attachments logic ---
const onAttachmentChange = (event, application) => {
  const files = event.target.files;
  if (!files.length) return;

  // Only allow .docx and .pdf
  const validFiles = Array.from(files).filter(f =>
    f.type === 'application/pdf' ||
    f.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    f.name.endsWith('.pdf') ||
    f.name.endsWith('.docx')
  );

  if (!application.attachments) application.attachments = [];
  for (const file of validFiles) {
    // Prevent duplicates by name
    if (!application.attachments.find(f => f.name === file.name)) {
      application.attachments.push(file);
    }
  }
};

// Utility to get display title with type
function getDisplayTitle(application) {
  // Map numeric type codes to descriptive names
  const typeMap = {
    '1': 'Легкая промышленность',
    '2': 'Тяжелая промышленность',
    '3': 'Отказное письмо',
    '4': 'Руководство по эксплуатации',
    '5': 'Паспорт продукции',
    '6': 'Обоснование безопасности',
    '7': 'ТУ',
    '8': 'Декларация соответствия',
    '9': 'Сертификация'
  };
  
  // Get the descriptive type name
  const typeName = typeMap[application.type] || '';
  
  // If we have a type name and the title doesn't already include it
  if (typeName && application.title && !application.title.includes(typeName)) {
    return `${application.title} (${typeName})`;
  }
  
  // If we have a type name but no title
  if (typeName && !application.title) {
    return `Заявка на сертификацию (${typeName})`;
  }
  
  // Fallback to original title or default
  return application.title || `Заявка на сертификацию ${application.appNumber || ''}`;
}

// Initialize component
// The downloadInvoice function is now imported from invoiceGenerator.js

let pollTimer = null
const schedulePolling = () => {
  clearInterval(pollTimer)
  pollTimer = null
  if (!backendMode.value) return
  const every = simulation.state?.status === 'running' ? 2000 : 5000
  pollTimer = setInterval(() => {
    if (document.visibilityState === 'visible' && !busyKey.value) applicationStore.refresh().catch(() => {})
  }, every)
}

onMounted(() => {
  selectedApplications.value = []
  refresh()
  schedulePolling()
})
watch([backendMode, () => simulation.state?.status], schedulePolling)
onBeforeUnmount(() => clearInterval(pollTimer))
</script>

<style scoped>
.application-tabs {
  border-bottom: 1px solid rgb(var(--v-theme-outline-variant));
}

.actions-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.actions-bar__left,
.actions-bar__right {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
  min-width: 0;
}

.actions-bar__left {
  flex: 1 1 380px;
}

.actions-bar__search {
  flex: 1 1 220px;
  max-width: 420px;
}

.application-list {
  display: flex;
  flex-direction: column;
}

.app-card {
  border: 1px solid rgb(var(--v-theme-outline-variant));
  border-left: 4px solid #CBD5E1;
  background: rgb(var(--v-theme-surface));
  border-radius: 16px !important;
  transition: box-shadow 0.2s ease, border-color 0.2s ease;
}

.app-card:hover {
  box-shadow: var(--md-elev-1) !important;
}

/* Status accent strip */
.app-card.status-draft { border-left-color: #94A3B8; }
.app-card.status-in_progress { border-left-color: #0EA5E9; }
.app-card.status-pending { border-left-color: #F59E0B; }
.app-card.status-approved { border-left-color: #10B981; }
.app-card.status-completed { border-left-color: #10B981; }
.app-card.status-rejected { border-left-color: #EF4444; }

.app-meta {
  display: flex;
  align-items: center;
  font-size: 12px;
  color: #64748B;
  margin-bottom: 4px;
}

.app-number {
  font-weight: 700;
  color: rgb(var(--v-theme-primary));
  letter-spacing: 0.2px;
}

.app-title {
  font-size: 15px;
  font-weight: 500;
  color: rgb(var(--v-theme-on-surface));
  line-height: 1.35;
  cursor: pointer;
  transition: color 0.15s ease;
}

.app-title:hover {
  color: rgb(var(--v-theme-primary));
}

.app-client {
  display: flex;
  align-items: center;
  font-size: 13px;
  color: #64748B;
  margin-top: 4px;
}

.status-chip {
  letter-spacing: 0.3px;
  flex-shrink: 0;
}

.app-info {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
  gap: 10px 24px;
  background: rgb(var(--v-theme-surface-container-low));
  border-radius: 12px;
  padding: 12px 16px;
}

.info-item {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.info-label {
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.5px;
  text-transform: uppercase;
  color: #94A3B8;
  margin-bottom: 2px;
}

.info-value {
  display: flex;
  align-items: center;
  font-size: 13px;
  font-weight: 500;
  color: #1E293B;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.info-value.unassigned {
  color: #94A3B8;
  font-weight: 400;
}

.attach-link {
  display: inline-flex;
  align-items: center;
  font-size: 13px;
  font-weight: 500;
  color: rgb(var(--v-theme-primary));
  cursor: pointer;
}

.attach-link:hover {
  text-decoration: underline;
}

.checkbox-column {
  width: 48px;
  min-width: 48px;
  background-color: #F8FAFC;
  border-right: 1px solid #E2E8F0;
  border-radius: 8px 0 0 8px;
}

.empty-state {
  border-color: #E2E8F0;
}
</style>

<style scoped>
.app-card-header {
  display: flex;
  flex-wrap: wrap-reverse;
  justify-content: space-between;
  align-items: flex-start;
  gap: 8px 16px;
}

.app-card-header__main {
  flex: 1 1 260px;
  min-width: 0;
}

.app-meta {
  flex-wrap: wrap;
}

.app-card :deep(.v-card-actions) {
  flex-wrap: wrap;
  row-gap: 8px;
}

.app-title,
.app-client {
  overflow-wrap: anywhere;
}

.app-client {
  flex-wrap: wrap;
}
</style>

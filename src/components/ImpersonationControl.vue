<template>
  <!-- banner while impersonating -->
  <div v-if="authStore.isImpersonating" class="imp-bar" role="status">
    <v-icon size="18" class="me-2">mdi-account-eye</v-icon>
    <span class="imp-bar__text">
      Вы смотрите глазами: <b>{{ authStore.user?.name }}</b> · {{ roleName(authStore.role) }}
      <span class="d-none d-sm-inline">— действия записываются в журнал от имени {{ authStore.impersonator?.name }}</span>
    </span>
    <span class="imp-bar__spacer"></span>
    <v-btn size="small" variant="flat" color="white" class="text-primary" prepend-icon="mdi-swap-horizontal" @click="open = true">Другая роль</v-btn>
    <v-btn size="small" variant="outlined" color="white" class="ms-2" prepend-icon="mdi-keyboard-return" :loading="busy" @click="stop">Вернуться</v-btn>
  </div>

  <v-dialog v-model="open" max-width="560" scrollable>
    <v-card>
      <v-card-item class="pt-5 px-6">
        <v-card-title>Смотреть глазами роли</v-card-title>
        <v-card-subtitle class="text-wrap">Интерфейс, меню и доступные действия будут такими, как у выбранного пользователя.</v-card-subtitle>
      </v-card-item>
      <div class="px-6">
        <v-chip-group v-model="role" mandatory selected-class="text-primary" column>
          <v-chip v-for="r in roles" :key="r.value" :value="r.value" :prepend-icon="r.icon" variant="tonal" filter>{{ r.label }}</v-chip>
        </v-chip-group>
      </div>
      <v-card-text class="px-4" style="max-height: 420px">
        <v-progress-linear v-if="loading" indeterminate color="primary" class="mb-2" />
        <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mb-2">{{ error }}</v-alert>
        <v-list density="comfortable" rounded="lg">
          <v-list-item
            v-for="u in usersOfRole"
            :key="u.id"
            :title="u.name"
            :subtitle="u.email + (u.specialization ? ' · ' + u.specialization : '')"
            rounded="lg"
            :disabled="busy"
            @click="choose(u)"
          >
            <template #prepend>
              <v-avatar color="primary-container" size="36"><span class="text-primary text-caption font-weight-medium">{{ initials(u.name) }}</span></v-avatar>
            </template>
            <template #append><v-icon>mdi-chevron-right</v-icon></template>
          </v-list-item>
        </v-list>
      </v-card-text>
      <v-card-actions class="px-6 pb-4">
        <v-spacer />
        <v-btn variant="text" @click="open = false">Закрыть</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { useApplicationStore } from '@/stores/applicationStore'
import { DEMO_USERS, ROLE_NAMES, baseRole } from '@/data/demoUsers'
import { appMode } from '@/services/mode'
import { backendApi } from '@/services/backendApi'
import { notify } from '@/composables/useNotify'
import { impersonationUi } from '@/composables/useImpersonation'

const authStore = useAuthStore()
const applicationStore = useApplicationStore()
const router = useRouter()

const open = computed({ get: () => impersonationUi.dialogOpen, set: (v) => { impersonationUi.dialogOpen = v } })
const role = ref('client')
const loading = ref(false)
const busy = ref(false)
const error = ref('')
const backendUsers = ref([])

const roles = [
  { value: 'client', label: 'Клиент', icon: 'mdi-domain' },
  { value: 'expert', label: 'Эксперт', icon: 'mdi-account-hard-hat' },
  { value: 'manager', label: 'Менеджер', icon: 'mdi-account-tie' },
  { value: 'admin', label: 'Администратор', icon: 'mdi-shield-account' }
]
const roleName = (r) => ROLE_NAMES[r] || r
const initials = (n) => String(n || '?').replace(/[^\p{L}\s]/gu, ' ').split(/\s+/).filter((w) => w && !/^(ООО|ЗАО|ИП|АО)$/.test(w)).map((w) => w[0]).join('').slice(0, 2).toUpperCase()

const usersOfRole = computed(() => {
  const list = appMode.mode === 'backend' ? backendUsers.value : DEMO_USERS
  const selfId = authStore.impersonator?.id ?? authStore.user?.id
  return list.filter((u) => baseRole(u.role) === role.value && String(u.id) !== String(selfId))
})

watch(open, async (v) => {
  if (!v || appMode.mode !== 'backend' || backendUsers.value.length) return
  loading.value = true
  error.value = ''
  try {
    // the list is requested with the admin's own token
    if (authStore.isImpersonating) await authStore.stopImpersonation()
    backendUsers.value = await backendApi.listUsers()
  } catch (e) {
    error.value = e.message
  } finally {
    loading.value = false
  }
})

async function choose(u) {
  busy.value = true
  try {
    await authStore.startImpersonation({ id: u.id, role: baseRole(u.role) })
    open.value = false
    await applicationStore.refresh().catch(() => {})
    notify(`Интерфейс глазами: ${u.name} (${roleName(baseRole(u.role))})`, 'info')
    router.push('/')
  } catch (e) {
    notify(e.message, 'error')
  } finally {
    busy.value = false
  }
}

async function stop() {
  busy.value = true
  try {
    await authStore.stopImpersonation()
    await applicationStore.refresh().catch(() => {})
    notify('Вы вернулись к учётной записи администратора', 'success')
    router.push('/')
  } finally {
    busy.value = false
  }
}

</script>

<style scoped>
.imp-bar {
  display: flex;
  align-items: center;
  background: rgb(var(--v-theme-primary));
  color: rgb(var(--v-theme-on-primary));
  padding: 8px 16px;
  flex-wrap: wrap;
  gap: 8px;
  border-radius: 16px;
  margin-bottom: 16px;
  position: sticky;
  top: 72px;
  z-index: 5;
  box-shadow: var(--md-elev-1);
}
.imp-bar__spacer { flex: 1 1 auto; }
.imp-bar__text { font-size: 14px; min-width: 0; }
</style>

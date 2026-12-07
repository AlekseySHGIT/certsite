<template>
  <v-container class="fill-height">
    <v-row justify="center" align="center">
      <v-col cols="12" sm="8" md="6" lg="4">
        <v-card class="login-card auth-card pa-2 pa-sm-4" rounded="xl" variant="flat">
          <v-card-title class="text-h5 text-center pa-4 pt-6">
            Вход в систему
          </v-card-title>

          <v-card-text>
            <v-form ref="form" v-model="valid" @submit.prevent="handleSubmit">
              <v-text-field
                v-model="email"
                label="Email"
                type="email"
             
                required
                prepend-inner-icon="mdi-email-outline"
                :rules="emailRules"
                variant="outlined"
                density="comfortable"
                class="mb-4"
              ></v-text-field>

              <v-text-field
                v-model="password"
                label="Пароль"
                :type="showPassword ? 'text' : 'password'"
                :rules="passwordRules"
                required
                prepend-inner-icon="mdi-lock-outline"
                :append-inner-icon="showPassword ? 'mdi-eye' : 'mdi-eye-off'"
                @click:append-inner="showPassword = !showPassword"
                variant="outlined"
                density="comfortable"
                class="mb-6"
              ></v-text-field>

              <v-btn
                block
                color="primary"
                size="large"
                type="submit"
                :loading="loading"
                :disabled="!valid || loading"
              >
                Войти
              </v-btn>
            </v-form>
          </v-card-text>

          <v-card-text class="pt-0">
            <v-divider class="mb-4" />
            <div class="text-caption text-medium-emphasis mb-2">
              Быстрый вход (демо-учётные записи, пароль = email{{ backend ? ', созданы в PostgreSQL' : '' }}):
            </div>
            <div class="quick-roles">
              <v-menu v-for="g in quickGroups" :key="g.role" location="bottom">
                <template #activator="{ props: menuProps }">
                  <v-chip v-bind="menuProps" :prepend-icon="g.icon" variant="tonal" :color="g.color">
                    {{ g.label }} · {{ g.users.length }}
                  </v-chip>
                </template>
                <v-list density="compact" max-height="320">
                  <v-list-item v-for="u in g.users" :key="u.email" :title="u.name" :subtitle="u.email" @click="quickLogin(u)" />
                </v-list>
              </v-menu>
            </div>
          </v-card-text>

          <v-card-actions class="justify-center pb-4">
            <v-btn
              variant="text"
              color="primary"
              :to="{ name: 'register' }"
              :disabled="loading"
            >
              Зарегистрироваться
            </v-btn>
          </v-card-actions>
        </v-card>
      </v-col>
    </v-row>

    <!-- Error Alert -->
    <v-snackbar
      v-model="showError"
      color="error"
      timeout="3000"
      location="top"
    >
      {{ errorMessage }}
      <template v-slot:actions>
        <v-btn
          color="white"
          variant="text"
          @click="showError = false"
        >
          Закрыть
        </v-btn>
      </template>
    </v-snackbar>
  </v-container>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '../stores/authStore'
import { DEMO_USERS, baseRole } from '../data/demoUsers'
import { appMode } from '../services/mode'
import { computed } from 'vue'

const router = useRouter()
const authStore = useAuthStore()

const form = ref(null)
const valid = ref(false)
const loading = ref(false)
const showPassword = ref(false)
const showError = ref(false)
const errorMessage = ref('')

// Pre-fill admin credentials
const email = ref('admin@admin.cc')
const password = ref('admin@admin.cc')

const emailRules = [
  v => !!v || 'Email обязателен',
  v => /.+@.+\..+/.test(v) || 'Email должен быть валидным',
]

const passwordRules = [
  v => !!v || 'Пароль обязателен',
  v => v.length >= 4 || 'Пароль должен быть не менее 4 символов',
]

const backend = computed(() => appMode.mode === 'backend')
const quickGroups = [
  { role: 'client', label: 'Клиенты', icon: 'mdi-domain', color: 'primary' },
  { role: 'expert', label: 'Эксперты', icon: 'mdi-account-hard-hat', color: 'warning' },
  { role: 'manager', label: 'Менеджеры', icon: 'mdi-account-tie', color: 'info' },
  { role: 'admin', label: 'Администраторы', icon: 'mdi-shield-account', color: 'error' }
].map(g => ({ ...g, users: DEMO_USERS.filter(u => baseRole(u.role) === g.role) }))

const quickLogin = async (u) => {
  email.value = u.email
  password.value = u.email
  valid.value = true
  await handleSubmit()
}

const handleSubmit = async () => {
  if (!valid.value) return

  loading.value = true
  try {
    await authStore.login(email.value, password.value)
    router.push({ name: 'home' })
  } catch (error) {
    errorMessage.value = error.message || 'Ошибка при входе'
    showError.value = true
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  // Reset any previous auth errors (do not drop an active session)
  authStore.error = null
})
</script>

<style scoped>
.quick-roles {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

</style>

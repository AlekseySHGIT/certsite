<template>
  <v-app-bar flat height="64" class="app-header" color="background">
    <v-app-bar-nav-icon
      class="d-md-none"
      aria-label="Открыть меню"
      @click="toggleDrawer"
    ></v-app-bar-nav-icon>

    <v-app-bar-title class="app-header__title">
      {{ pageTitle }}
    </v-app-bar-title>

    <ModeSwitcher />

    <v-btn
      v-if="authStore.isAdmin && !authStore.isImpersonating"
      variant="text"
      prepend-icon="mdi-account-eye"
      class="ms-1"
      title="Посмотреть интерфейс глазами другой роли"
      @click="openImpersonationDialog"
    >
      <span class="d-none d-lg-inline">Смотреть как…</span>
    </v-btn>

    <template v-if="authStore.isAuthenticated">
      <v-btn
        variant="text"
        class="app-header__user"
        to="/profile"
        :title="`Личный кабинет — ${authStore.user?.name}`"
      >
        <v-avatar size="32" color="primary" class="me-sm-2">
          <v-icon size="18">mdi-account</v-icon>
        </v-avatar>
        <span class="app-header__user-text d-none d-sm-flex">
          <span class="app-header__user-name">{{ authStore.user?.name }}</span>
          <span class="app-header__user-role">{{ getRoleName(authStore.role) }}</span>
        </span>
      </v-btn>

      <v-btn
        variant="tonal"
        class="ms-2 me-2"
        prepend-icon="mdi-logout"
        @click="logout"
      >
        <span class="d-none d-sm-inline">Выйти</span>
      </v-btn>
    </template>

    <template v-else>
      <v-btn variant="text" prepend-icon="mdi-login" to="/login">Войти</v-btn>
      <v-btn variant="flat" color="primary" class="ms-2 me-2" prepend-icon="mdi-account-plus" to="/register">
        <span class="d-none d-sm-inline">Регистрация</span>
      </v-btn>
    </template>
  </v-app-bar>
</template>

<script setup>
import { computed } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { useAuthStore } from '../stores/auth'
import { toggleDrawer } from '../composables/useLayout'
import { openImpersonationDialog } from '../composables/useImpersonation'
import ModeSwitcher from './ModeSwitcher.vue'

const router = useRouter()
const route = useRoute()
const authStore = useAuthStore()

const pageTitle = computed(() => route.meta?.title || (route.name === 'login' ? 'Вход' : route.name === 'register' ? 'Регистрация' : ''))

const getRoleName = (role) => {
  const roles = {
    admin: 'Администратор',
    manager: 'Менеджер',
    expert: 'Эксперт',
    client: 'Клиент',
    guest: 'Гость'
  }
  return roles[role] || role
}

const logout = () => {
  if (authStore.isImpersonating) authStore.stopImpersonation()
  authStore.logout()
  router.push('/login')
}
</script>

<style scoped>
.app-header {
  padding: 0 8px;
}

.app-header__title {
  font-size: 22px;
  font-weight: 400;
  color: rgb(var(--v-theme-on-surface));
}

.app-header__user {
  height: 48px !important;
  padding: 0 12px 0 8px !important;
  max-width: 320px;
}

.app-header__user :deep(.v-btn__content) {
  min-width: 0;
}

.app-header__user-text {
  flex-direction: column;
  align-items: flex-start;
  line-height: 1.2;
  min-width: 0;
  text-align: left;
}

.app-header__user-name {
  font-size: 14px;
  font-weight: 500;
  max-width: 220px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.app-header__user-role {
  font-size: 12px;
  opacity: .7;
  font-weight: 400;
}
</style>

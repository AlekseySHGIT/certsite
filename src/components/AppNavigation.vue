<template>
  <v-navigation-drawer
    v-model="drawerOpen"
    :permanent="mdAndUp"
    :temporary="!mdAndUp"
    :width="280"
    class="navigation-drawer"
    border="0"
  >
    <div class="nav-brand">
      <v-avatar color="primary" size="40" rounded="lg" class="nav-logo">
        <v-icon color="white">mdi-card-account-details-outline</v-icon>
      </v-avatar>
      <span class="nav-title">Центр сертификации</span>
    </div>

    <!-- Primary action (Material FAB-style) -->
    <Can I="create" a="Application">
      <div class="px-3 pb-3">
        <v-btn
          class="nav-fab"
          color="primary-container"
          size="large"
          rounded="lg"
          prepend-icon="mdi-plus"
          to="/application/create"
          block
          flat
        >
          Создать заявку
        </v-btn>
      </div>
    </Can>

    <v-list density="comfortable" nav class="nav-list px-3" color="primary">
      <v-list-item
        v-for="route in menuItems"
        :key="route.path"
        :prepend-icon="route.meta.icon"
        :title="route.meta.title"
        :value="route.name"
        :to="route.path"
        :exact="route.path === '/'"
        rounded="pill"
      ></v-list-item>
    </v-list>

    <template v-slot:append>
      <div class="pa-3">
        <v-menu v-model="userMenu" location="top" :close-on-content-click="true">
          <template v-slot:activator="{ props }">
            <v-btn
              block
              variant="tonal"
              color="primary"
              size="large"
              class="nav-user-btn"
              v-bind="props"
            >
              <v-avatar size="30" color="primary" class="me-2 flex-shrink-0">
                <span class="text-white text-caption font-weight-medium">{{ userInitials }}</span>
              </v-avatar>
              <span class="nav-user-name">{{ authStore.user?.name || 'Гость' }}</span>
              <v-icon class="ms-auto">mdi-chevron-up</v-icon>
            </v-btn>
          </template>

          <v-card min-width="220" rounded="lg">
            <v-list density="comfortable">
              <template v-if="authStore.isAuthenticated">
                <v-list-item :to="{ name: 'personal-account' }" prepend-icon="mdi-account-circle-outline" title="Личный кабинет" />
                <v-list-item :to="{ name: 'profile' }" prepend-icon="mdi-card-account-details-outline" title="Профиль" />
                <v-divider class="my-1"></v-divider>
                <v-list-item @click="logout" prepend-icon="mdi-logout" title="Выйти" base-color="error" />
              </template>
              <template v-else>
                <v-list-item :to="{ name: 'login' }" prepend-icon="mdi-login" title="Войти" />
                <v-list-item :to="{ name: 'register' }" prepend-icon="mdi-account-plus-outline" title="Регистрация" />
              </template>
            </v-list>
          </v-card>
        </v-menu>
      </div>
    </template>
  </v-navigation-drawer>
</template>

<script setup>
import { ref, computed, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useDisplay } from 'vuetify'
import { useAuthStore } from '../stores/auth'
import { drawerOpen } from '../composables/useLayout'

const { mdAndUp } = useDisplay()
// open by default on desktop, closed on mobile
drawerOpen.value = mdAndUp.value
watch(mdAndUp, (v) => { drawerOpen.value = v })
const router = useRouter()
const authStore = useAuthStore()
const userMenu = ref(false)

// close the temporary drawer after navigation on mobile
router.afterEach(() => { if (!mdAndUp.value) drawerOpen.value = false })

const menuItems = computed(() => {
  const currentRole = authStore.isAuthenticated ? authStore.role : 'guest'
  // For admin, show all routes in the menu
  if (currentRole === 'admin') {
    return router.options.routes.filter(route => route.meta?.showInMenu)
  }
  // For others, filter by roles
  return router.options.routes.filter(route => 
    route.meta?.showInMenu && route.meta?.roles?.includes(currentRole)
  )
})

const userInitials = computed(() => {
  const name = authStore.user?.name || 'Гость'
  const words = name.replace(/[^\p{L}\s]/gu, ' ').split(/\s+/).filter(w => w && !/^(ООО|ОАО|ЗАО|ПАО|АО|ИП)$/i.test(w))
  return (words.length ? words : ['?'])
    .map(word => word[0])
    .join('')
    .toUpperCase()
    .slice(0, 2)
})

const logout = () => {
  authStore.logout()
  userMenu.value = false
  router.push('/login')
}
</script>

<style scoped>
.navigation-drawer {
  background: rgb(var(--v-theme-surface-container-low)) !important;
}

.nav-brand {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 20px 20px 16px;
}

.nav-title {
  font-size: 18px;
  font-weight: 500;
  line-height: 1.25;
  color: rgb(var(--v-theme-on-surface));
  min-width: 0;
}

.nav-fab {
  justify-content: flex-start;
  height: 56px !important;
  font-weight: 500;
  color: rgb(var(--v-theme-on-primary-container)) !important;
  box-shadow: 0 1px 3px rgba(0, 0, 0, .12), 0 4px 8px 3px rgba(0, 0, 0, .06) !important;
}

.nav-list {
  background-color: transparent !important;
}

.nav-list :deep(.v-list-item) {
  min-height: 48px;
  margin-bottom: 2px;
  color: rgb(var(--v-theme-on-surface-variant));
}

.nav-list :deep(.v-list-item-title) {
  font-size: 14px;
  font-weight: 500;
  letter-spacing: .1px;
  white-space: normal;
}

.nav-list :deep(.v-list-item--active) {
  color: rgb(var(--v-theme-on-primary-container)) !important;
}

.nav-list :deep(.v-list-item--active > .v-list-item__overlay) {
  background: rgb(var(--v-theme-primary-container));
  opacity: 1;
}

.nav-list :deep(.v-list-item--active .v-list-item__content),
.nav-list :deep(.v-list-item--active .v-list-item__prepend) {
  position: relative;
  z-index: 1;
}

.nav-user-btn {
  justify-content: flex-start;
  text-align: left;
}

.nav-user-btn :deep(.v-btn__content) {
  width: 100%;
  min-width: 0;
  flex-wrap: nowrap !important;
}

.nav-user-name {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>

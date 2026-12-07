<template>
  <v-app>
    <AppNavigation />
    <AppHeader />
    <v-main>
      <v-container fluid class="app-container">
        <ImpersonationControl />
        <router-view />
      </v-container>
    </v-main>

    <SimulationPanel />

    <!-- Global Material snackbar (replaces alert()) -->
    <v-snackbar
      v-model="notifyState.show"
      :color="notifyState.color"
      :timeout="notifyState.timeout"
      location="bottom"
      multi-line
    >
      <div class="d-flex align-center ga-3">
        <v-icon v-if="notifyState.icon">{{ notifyState.icon }}</v-icon>
        <span class="text-body-2">{{ notifyState.text }}</span>
      </div>
      <template #actions>
        <v-btn variant="text" @click="notifyState.show = false">Закрыть</v-btn>
      </template>
    </v-snackbar>
  </v-app>
</template>

<script setup>
import AppNavigation from './components/AppNavigation.vue'
import AppHeader from './components/AppHeader.vue'
import { notifyState, notify } from './composables/useNotify'
import ImpersonationControl from './components/ImpersonationControl.vue'
import SimulationPanel from './components/SimulationPanel.vue'
import { onAuthLost } from './services/backendApi'
import { useAuthStore } from './stores/auth'
import { useRouter } from 'vue-router'

const router = useRouter()
const authStore = useAuthStore()
onAuthLost((message) => {
  authStore.logout()
  notify(message, 'warning')
  router.push('/login')
})
</script>

<style>
.app-container {
  padding: 16px 24px 40px;
  max-width: 1600px;
}

@media (max-width: 600px) {
  .app-container {
    padding: 12px 12px 32px;
  }
}
</style>

<template>
  <v-container>
    <v-row>
      <v-col cols="12">
        <h1 class="text-h4 mb-4">Настройки прав доступа</h1>
      </v-col>
    </v-row>

    <v-row>
      <v-col cols="12">
        <v-card>
          <v-card-text>
            <v-table density="comfortable" hover>
              <thead>
                <tr>
                  <th>Страница</th>
                  <th v-for="role in roles" :key="role.id">{{ role.name }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="item in menuItems" :key="item.path">
                  <td>{{ item.name }}</td>
                  <td v-for="role in roles" :key="`${item.path}-${role.id}`">
                    <v-checkbox-btn
                      v-if="permissions[role.id]"
                      v-model="permissions[role.id][item.path]"
                      :label="'Доступ'"
                      density="compact"
                    ></v-checkbox-btn>
                  </td>
                </tr>
              </tbody>
            </v-table>
          </v-card-text>
          <v-card-actions>
            <v-spacer></v-spacer>
            <v-btn color="primary" variant="flat" prepend-icon="mdi-content-save-outline" @click="savePermissions">
              Сохранить изменения
            </v-btn>
          </v-card-actions>
        </v-card>
      </v-col>
    </v-row>

    <v-snackbar v-model="saved" color="success" timeout="2500" location="top">
      Права доступа сохранены
    </v-snackbar>
  </v-container>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { usePermissionStore } from '../stores/permissionStore'

const permissionStore = usePermissionStore()
const saved = ref(false)

const roles = [
  { id: 'guest', name: 'Гость сайта' },
  { id: 'client', name: 'Клиент' },
  { id: 'expert', name: 'Эксперт' },
  { id: 'manager', name: 'Менеджер' },
  { id: 'admin', name: 'Администратор' }
]

const menuItems = [
  { path: '/', name: 'Главная' },
  { path: '/applications', name: 'Заявки' },
  { path: '/application/create', name: 'Создание заявки' },
  { path: '/personal-account', name: 'Личный кабинет' },
  { path: '/profile', name: 'Профиль' },
  { path: '/news', name: 'Новости' },
  { path: '/about', name: 'О нас' },
  { path: '/docs', name: 'Документация' },
  { path: '/requests', name: 'Запросы (журнал)' },
  { path: '/settings', name: 'Настройки' }
]

const permissions = ref({})

const buildMatrix = () => {
  const matrix = {}
  roles.forEach(role => {
    matrix[role.id] = {}
    const paths = permissionStore.permissions[role.id]?.paths || []
    menuItems.forEach(item => {
      matrix[role.id][item.path] = paths.includes('*') || paths.includes(item.path)
    })
  })
  permissions.value = matrix
}

// Build the matrix synchronously so the template never reads an undefined role
// (previously crashed with "Cannot read properties of undefined (reading '/')"
// when navigating to this page from another route).
buildMatrix()

onMounted(async () => {
  if (!permissionStore.loaded) {
    await permissionStore.loadPermissions()
    buildMatrix()
  }
})

const savePermissions = () => {
  const updated = {}
  roles.forEach(role => {
    const existing = permissionStore.permissions[role.id] || { paths: [], actions: [] }
    updated[role.id] = {
      ...existing,
      paths: menuItems.filter(item => permissions.value[role.id][item.path]).map(item => item.path)
    }
  })
  permissionStore.updatePermissions(updated)
  saved.value = true
}
</script>

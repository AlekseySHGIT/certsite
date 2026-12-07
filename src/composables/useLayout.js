import { ref } from 'vue'

// Shared navigation drawer state (header burger button <-> drawer)
export const drawerOpen = ref(null)

export function toggleDrawer() {
  drawerOpen.value = !drawerOpen.value
}

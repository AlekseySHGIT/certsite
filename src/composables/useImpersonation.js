import { reactive } from 'vue'

// shared state between the header button and the global impersonation dialog/banner
export const impersonationUi = reactive({ dialogOpen: false })
export const openImpersonationDialog = () => { impersonationUi.dialogOpen = true }

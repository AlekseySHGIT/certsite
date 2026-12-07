// Unified permissions store. Kept as a re-export for backward compatibility
// with files importing usePermissionsStore — the single store lives in
// permissionStore.js (also used by the router guard).
export { usePermissionStore as usePermissionsStore } from './permissionStore'

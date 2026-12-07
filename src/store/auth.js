// Unified auth store. Kept as a re-export for backward compatibility with
// files importing from '../store/auth' — all state now lives in stores/auth.js
export { useAuthStore, USER_ROLES } from '../stores/auth'

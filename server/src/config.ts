const env = process.env

function required(name: string, fallback?: string): string {
  const v = env[name] ?? fallback
  if (v === undefined || v === '') throw new Error(`Missing required environment variable ${name}`)
  return v
}

const num = (name: string, fallback: number) => {
  const v = env[name]
  if (v === undefined || v === '') return fallback
  const n = Number(v)
  if (Number.isNaN(n)) throw new Error(`Environment variable ${name} must be a number`)
  return n
}

const bool = (name: string, fallback: boolean) => {
  const v = env[name]
  if (v === undefined || v === '') return fallback
  return ['1', 'true', 'yes', 'on'].includes(v.toLowerCase())
}

export const config = {
  nodeEnv: env.NODE_ENV ?? 'development',
  port: num('PORT', 8081),
  host: env.HOST ?? '0.0.0.0',
  databaseUrl: required('DATABASE_URL', 'postgres://certsite:certsite@localhost:5432/certsite'),
  temporal: {
    address: env.TEMPORAL_ADDRESS ?? 'localhost:7233',
    namespace: env.TEMPORAL_NAMESPACE ?? 'certsite',
    taskQueue: env.TEMPORAL_TASK_QUEUE ?? 'certsite-applications',
    /** public URL of Temporal UI, used for admin deep links */
    uiUrl: (env.TEMPORAL_UI_URL ?? 'http://localhost:8088').replace(/\/+$/, '')
  },
  jwt: {
    secret: required('JWT_SECRET', env.NODE_ENV === 'production' ? undefined : 'dev-only-secret-change-me-dev-only-secret-change-me'),
    issuer: env.JWT_ISSUER ?? 'certsite-api',
    audience: env.JWT_AUDIENCE ?? 'certsite-web',
    accessTtlSeconds: num('JWT_ACCESS_TTL_SECONDS', 15 * 60),
    refreshTtlSeconds: num('JWT_REFRESH_TTL_SECONDS', 7 * 24 * 3600),
    impersonationTtlSeconds: num('JWT_IMPERSONATION_TTL_SECONDS', 30 * 60)
  },
  corsOrigins: (env.CORS_ORIGINS ?? 'http://localhost:5173,http://localhost:3000,http://127.0.0.1:5173')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  seedDemo: bool('SEED_DEMO', true),
  expertReminderAfter: env.EXPERT_REMINDER_AFTER ?? '24 hours',
  fsaFailureRate: num('FSA_FAILURE_RATE', 0.3),
  fsaLatencyMs: num('FSA_LATENCY_MS', 800),
  /** base URL the simulation activities use to call the API like real users */
  simulationApiUrl: env.SIMULATION_API_URL ?? 'http://localhost:8081/api',
  trustProxy: bool('TRUST_PROXY', true)
}

if (config.jwt.secret.length < 32) {
  throw new Error('JWT_SECRET must be at least 32 characters')
}

if (/dev-insecure|change-me|dev-only/.test(config.jwt.secret)) {
  console.warn('[config] WARNING: JWT_SECRET is a development default — set a strong secret in .env before exposing the API')
}

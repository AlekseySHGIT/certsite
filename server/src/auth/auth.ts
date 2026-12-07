import { hash as argonHash, verify as argonVerify } from '@node-rs/argon2'
import { SignJWT, jwtVerify, type JWTPayload } from 'jose'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import type { Pool } from 'pg'
import { config } from '../config.js'
import type { Actor, Role } from '../shared/domain.js'

const secret = new TextEncoder().encode(config.jwt.secret)

// OWASP-recommended argon2id parameters (m=19 MiB, t=2, p=1)
const ARGON = { memoryCost: 19456, timeCost: 2, parallelism: 1 }

export const hashPassword = (password: string) => argonHash(password, ARGON)
export const verifyPassword = async (hash: string, password: string) => {
  try {
    return await argonVerify(hash, password)
  } catch {
    return false
  }
}

export interface AccessClaims extends JWTPayload {
  sub: string
  role: Role
  name: string
  email: string
  /** RFC 8693 actor claim: present when an admin views the system as this user */
  act?: { sub: string; name: string }
}

export interface UserRow {
  id: string
  email: string
  name: string
  role: Role
  profile: Record<string, unknown>
  password_hash?: string
}

export async function signAccessToken(user: UserRow, opts: { act?: { sub: string; name: string }; ttl?: number } = {}) {
  const ttl = opts.ttl ?? config.jwt.accessTtlSeconds
  const token = await new SignJWT({ role: user.role, name: user.name, email: user.email, ...(opts.act ? { act: opts.act } : {}) })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setSubject(user.id)
    .setIssuer(config.jwt.issuer)
    .setAudience(config.jwt.audience)
    .setIssuedAt()
    .setJti(randomUUID())
    .setExpirationTime(`${ttl}s`)
    .sign(secret)
  return { token, expiresIn: ttl }
}

export async function verifyAccessToken(token: string): Promise<AccessClaims> {
  const { payload } = await jwtVerify(token, secret, {
    issuer: config.jwt.issuer,
    audience: config.jwt.audience,
    algorithms: ['HS256']
  })
  const p = payload as AccessClaims
  if (!p.sub || !p.role) throw new Error('Malformed token')
  return p
}

export function actorFromClaims(c: AccessClaims): Actor {
  return {
    id: c.sub,
    name: c.name,
    role: c.role,
    ...(c.act ? { impersonatedBy: { id: c.act.sub, name: c.act.name } } : {})
  }
}

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex')

/** Opaque refresh tokens: stored hashed, rotated on every use, reuse revokes the whole family. */
export class RefreshTokens {
  constructor(private pool: Pool) {}

  async issue(userId: string, meta: { ip?: string; userAgent?: string }, familyId: string = randomUUID()) {
    const raw = randomBytes(48).toString('base64url')
    const r = await this.pool.query<{ id: string }>(
      `INSERT INTO refresh_tokens (user_id, family_id, token_hash, expires_at, ip, user_agent)
       VALUES ($1,$2,$3, now() + make_interval(secs => $4), $5, $6) RETURNING id`,
      [userId, familyId, sha256(raw), config.jwt.refreshTtlSeconds, meta.ip ?? null, meta.userAgent?.slice(0, 300) ?? null]
    )
    return { token: raw, id: r.rows[0].id, familyId }
  }

  /** Returns the user id and a new token, or throws on invalid / reused / expired tokens. */
  async rotate(raw: string, meta: { ip?: string; userAgent?: string }) {
    const client = await this.pool.connect()
    try {
      await client.query('BEGIN')
      const r = await client.query<{ id: string; user_id: string; family_id: string; expires_at: Date; revoked_at: Date | null }>(
        'SELECT id, user_id, family_id, expires_at, revoked_at FROM refresh_tokens WHERE token_hash=$1 FOR UPDATE',
        [sha256(raw)]
      )
      const row = r.rows[0]
      if (!row) throw new AuthError('Недействительный refresh-токен', 'invalid')
      if (row.revoked_at) {
        // reuse detected -> kill the whole family (possible token theft)
        await client.query('UPDATE refresh_tokens SET revoked_at = now() WHERE family_id=$1 AND revoked_at IS NULL', [row.family_id])
        await client.query('COMMIT')
        throw new AuthError('Refresh-токен уже использован — сессия завершена из соображений безопасности', 'reuse')
      }
      if (row.expires_at.getTime() < Date.now()) throw new AuthError('Сессия истекла, войдите снова', 'expired')
      const raw2 = randomBytes(48).toString('base64url')
      const ins = await client.query<{ id: string }>(
        `INSERT INTO refresh_tokens (user_id, family_id, token_hash, expires_at, ip, user_agent)
         VALUES ($1,$2,$3, now() + make_interval(secs => $4), $5, $6) RETURNING id`,
        [row.user_id, row.family_id, sha256(raw2), config.jwt.refreshTtlSeconds, meta.ip ?? null, meta.userAgent?.slice(0, 300) ?? null]
      )
      await client.query('UPDATE refresh_tokens SET revoked_at=now(), replaced_by=$2 WHERE id=$1', [row.id, ins.rows[0].id])
      await client.query('COMMIT')
      return { userId: row.user_id, token: raw2 }
    } catch (e) {
      await client.query('ROLLBACK').catch(() => {})
      throw e
    } finally {
      client.release()
    }
  }

  async revokeFamilyOf(raw: string) {
    await this.pool.query(
      `UPDATE refresh_tokens SET revoked_at = now()
       WHERE family_id = (SELECT family_id FROM refresh_tokens WHERE token_hash=$1) AND revoked_at IS NULL`,
      [sha256(raw)]
    )
  }
}

export class AuthError extends Error {
  constructor(message: string, public code: string) {
    super(message)
  }
}

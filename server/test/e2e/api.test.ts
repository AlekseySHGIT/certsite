/**
 * End-to-end tests against a running stack (API + worker + Temporal + Postgres).
 *   API_URL=http://localhost:8081/api npm run test:e2e
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'

const API = process.env.API_URL ?? 'http://localhost:8081/api'

async function http(method: string, path: string, body?: unknown, token?: string) {
  const res = await fetch(API + path, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body)
  })
  const text = await res.text()
  return { status: res.status, body: text ? JSON.parse(text) : null }
}

async function login(email: string) {
  const r = await http('POST', '/auth/login', { email, password: email })
  assert.equal(r.status, 200, `login ${email}: ${JSON.stringify(r.body)}`)
  return r.body as { accessToken: string; refreshToken: string; user: any }
}

test('health reports database and temporal', async () => {
  const r = await http('GET', '/health')
  assert.equal(r.status, 200)
  assert.equal(r.body.database, 'ok')
  assert.equal(r.body.temporal, 'ok')
})

test('auth: wrong password is rejected and audited', async () => {
  const r = await http('POST', '/auth/login', { email: 'client@client.cc', password: 'nope' })
  assert.equal(r.status, 401)
})

test('auth: protected routes need a valid JWT', async () => {
  assert.equal((await http('GET', '/applications')).status, 401)
  const { accessToken } = await login('client@client.cc')
  const tampered = accessToken.slice(0, -3) + (accessToken.endsWith('a') ? 'bbb' : 'aaa')
  assert.equal((await http('GET', '/applications', undefined, tampered)).status, 401)
})

test('auth: refresh rotates tokens and detects reuse', async () => {
  const s = await login('client1@client.cc')
  const r1 = await http('POST', '/auth/refresh', { refreshToken: s.refreshToken })
  assert.equal(r1.status, 200)
  assert.notEqual(r1.body.refreshToken, s.refreshToken)
  const reuse = await http('POST', '/auth/refresh', { refreshToken: s.refreshToken })
  assert.equal(reuse.status, 401)
  // the whole family is revoked after reuse
  const r2 = await http('POST', '/auth/refresh', { refreshToken: r1.body.refreshToken })
  assert.equal(r2.status, 401)
})

test('full lifecycle through Temporal: create → submit → take → FSA → approve → certificate', async () => {
  const client = await login('client@client.cc')
  const expert = await login('expert@expert.cc')
  const manager = await login('manager@manager.cc')

  const c = await http('POST', '/applications', { data: { title: 'E2E: станок', taskType: 'heavy', productName: 'Станок', status: 'completed', expertId: 'hack' } }, client.accessToken)
  assert.equal(c.status, 201, JSON.stringify(c.body))
  assert.equal(c.body.status, 'draft', 'protected fields in data must be ignored')
  assert.ok(c.body.appNumber > 0)
  const id = c.body.id

  // client cannot approve
  const bad = await http('POST', `/applications/${id}/actions/approve`, {}, client.accessToken)
  assert.equal(bad.status, 409)

  const sub = await http('POST', `/applications/${id}/actions/submit`, {}, client.accessToken)
  assert.equal(sub.status, 200, JSON.stringify(sub.body))
  assert.equal(sub.body.status, 'in_progress')
  assert.match(sub.body.invoiceNumber, /^СЧ-/)

  // sending to FSA without an expert violates the rules
  const noExpert = await http('POST', `/applications/${id}/actions/send-to-fsa`, {}, manager.accessToken)
  assert.equal(noExpert.status, 409)
  assert.match(noExpert.body.message, /эксперт/i)

  const take = await http('POST', `/applications/${id}/actions/take`, {}, expert.accessToken)
  assert.equal(take.status, 200, JSON.stringify(take.body))
  assert.equal(take.body.expert, 'Петр Николаевич')

  const fsa = await http('POST', `/applications/${id}/actions/send-to-fsa`, {}, manager.accessToken)
  assert.equal(fsa.status, 200, JSON.stringify(fsa.body))
  assert.equal(fsa.body.status, 'pending')
  assert.match(fsa.body.fsaNumber, /ЕАЭС/)

  const ap = await http('POST', `/applications/${id}/actions/approve`, { comment: 'ok' }, expert.accessToken)
  assert.equal(ap.status, 200)
  assert.equal(ap.body.status, 'approved')

  const cert = await http('POST', `/applications/${id}/actions/issue-certificate`, {}, manager.accessToken)
  assert.equal(cert.status, 200)
  assert.equal(cert.body.status, 'completed')
  assert.match(cert.body.certificateNumber, /ЕАЭС RU/)

  const detail = await http('GET', `/applications/${id}`, undefined, client.accessToken)
  assert.equal(detail.status, 200)
  const types = detail.body.history.map((h: any) => h.type)
  for (const t of ['created', 'submitted', 'invoice', 'expert_assigned', 'fsa_sent', 'fsa_registered', 'approved', 'certificate']) {
    assert.ok(types.includes(t), `history has ${t}: ${types}`)
  }
  assert.equal(detail.body.workflow.status, 'COMPLETED')
})

test('reject → client fixes → resubmit', async () => {
  const client = await login('client2@client.cc')
  const expert = await login('expert2@expert.cc')
  const c = await http('POST', '/applications', { data: { title: 'E2E: обувь', taskType: 'light' }, submit: true }, client.accessToken)
  assert.equal(c.body.status, 'in_progress')
  const id = c.body.id
  await http('POST', `/applications/${id}/actions/take`, {}, expert.accessToken)
  const rj = await http('POST', `/applications/${id}/actions/reject`, { reason: 'Нет протокола испытаний' }, expert.accessToken)
  assert.equal(rj.body.status, 'rejected')
  const ed = await http('PUT', `/applications/${id}`, { data: { comments: 'Протокол приложен' } }, client.accessToken)
  assert.equal(ed.status, 200)
  assert.equal(ed.body.status, 'draft')
  const rs = await http('POST', `/applications/${id}/actions/submit`, {}, client.accessToken)
  assert.equal(rs.body.status, 'in_progress')
  assert.equal(rs.body.expert, 'Иван Сергеевич', 'expert stays assigned after resubmit')
})

test('visibility: clients see only their own applications', async () => {
  const a = await login('client@client.cc')
  const b = await login('client2@client.cc')
  const listA = await http('GET', '/applications', undefined, a.accessToken)
  const listB = await http('GET', '/applications', undefined, b.accessToken)
  assert.ok(listA.body.every((x: any) => x.clientId === a.user.id))
  const foreign = listB.body[0]
  if (foreign) assert.equal((await http('GET', `/applications/${foreign.id}`, undefined, a.accessToken)).status, 404)
})

test('admin can view the system as another user (impersonation)', async () => {
  const admin = await login('admin@admin.cc')
  const client = await login('client@client.cc')
  assert.equal((await http('POST', '/auth/impersonate', { role: 'client' }, client.accessToken)).status, 403)
  const imp = await http('POST', '/auth/impersonate', { role: 'expert' }, admin.accessToken)
  assert.equal(imp.status, 200)
  assert.equal(imp.body.user.role, 'expert')
  const me = await http('GET', '/auth/me', undefined, imp.body.accessToken)
  assert.equal(me.body.user.role, 'expert')
  assert.equal(me.body.impersonatedBy.name, 'Администратор')
  // nested impersonation is not allowed, and an impersonated expert cannot read the audit log
  assert.equal((await http('POST', '/auth/impersonate', { role: 'client' }, imp.body.accessToken)).status, 403)
  assert.equal((await http('GET', '/audit', undefined, imp.body.accessToken)).status, 403)
})

test('audit journal records logins, actions and failures', async () => {
  const admin = await login('admin@admin.cc')
  const r = await http('GET', '/audit?limit=500', undefined, admin.accessToken)
  assert.equal(r.status, 200)
  const actions = new Set(r.body.map((e: any) => e.action))
  for (const a of ['auth.login', 'auth.login_failed', 'application.create', 'application.approve', 'application.reject', 'auth.impersonate', 'workflow.fsa_registered']) {
    assert.ok(actions.has(a), `audit has ${a}`)
  }
  const client = await login('client@client.cc')
  assert.equal((await http('GET', '/audit', undefined, client.accessToken)).status, 403)
})

test('portal simulation runs through Temporal with real API calls', { timeout: 240_000 }, async () => {
  const admin = await login('admin@admin.cc')
  const start = await http('POST', '/simulation', { participants: 8, stepDelayMs: 300, rejectRate: 0.3 }, admin.accessToken)
  assert.equal(start.status, 201, JSON.stringify(start.body))
  const again = await http('POST', '/simulation', { participants: 8 }, admin.accessToken)
  assert.equal(again.status, 409, 'only one simulation at a time')
  let sim: any
  for (let i = 0; i < 200; i++) {
    await new Promise((r) => setTimeout(r, 1000))
    sim = (await http('GET', '/simulation/current', undefined, admin.accessToken)).body.simulation
    if (sim && sim.status !== 'running') break
  }
  assert.equal(sim.status, 'completed', JSON.stringify(sim?.log?.slice(-5)))
  assert.ok(sim.stats.created >= 5, JSON.stringify(sim.stats))
  assert.ok(sim.stats.logins >= 6)
  const audit = await http('GET', '/audit?source=simulation&limit=500', undefined, admin.accessToken)
  assert.ok(audit.body.length > 10)
})

test('100 demo users exist, created through Temporal', async () => {
  const admin = await login('admin@admin.cc')
  const users = await http('GET', '/users', undefined, admin.accessToken)
  assert.equal(users.body.length, 100)
  const byRole: Record<string, number> = {}
  for (const u of users.body) byRole[u.role] = (byRole[u.role] ?? 0) + 1
  assert.deepEqual(byRole, { admin: 8, manager: 12, expert: 20, client: 60 })
})

test('admin gets Temporal UI links for every history event, other roles do not', async () => {
  const client = await login('client7@certsite.cc')
  const expert = await login('expert6@certsite.cc')
  const admin = await login('admin@admin.cc')
  const c = await http('POST', '/applications', { data: { title: 'E2E: ссылки Temporal', taskType: 'heavy' }, submit: true }, client.accessToken)
  await http('POST', `/applications/${c.body.id}/actions/take`, {}, expert.accessToken)
  const asAdmin = await http('GET', `/applications/${c.body.id}`, undefined, admin.accessToken)
  assert.ok(asAdmin.body.workflow.temporalUrl.includes(`/namespaces/certsite/workflows/application-${c.body.id}/`))
  for (const h of asAdmin.body.history) assert.match(h.temporalUrl, /\/history(\/events\/\d+)?$/, `link for ${h.type}`)
  const taken = asAdmin.body.history.find((h: any) => h.type === 'expert_assigned')
  assert.match(taken.temporalUrl, /\/history\/events\/\d+$/, 'user action points to its Update event')
  const created = asAdmin.body.history.find((h: any) => h.type === 'created')
  assert.match(created.temporalUrl, /\/history\/events\/1$/)
  const asClient = await http('GET', `/applications/${c.body.id}`, undefined, client.accessToken)
  assert.equal(asClient.body.history[0].temporalUrl, undefined)
  assert.equal(asClient.body.workflow.temporalUrl, undefined)
  // audit rows carry a resolvable link for the admin
  const audit = await http('GET', '/audit?action=application.takeInWork&limit=5', undefined, admin.accessToken)
  const row = audit.body.find((r: any) => r.target === `№${c.body.appNumber}`)
  assert.ok(row?.temporalUrl && row.updateId)
  const link = await http('GET', `/temporal/link?workflowId=${encodeURIComponent(row.workflowId)}&updateId=${row.updateId}`, undefined, admin.accessToken)
  assert.match(link.body.url, /\/history\/events\/\d+$/)
  assert.equal((await http('GET', `/temporal/link?workflowId=x`, undefined, client.accessToken)).status, 403)
})

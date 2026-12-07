import { test } from 'node:test'
import assert from 'node:assert/strict'
import { allowedCommands, assertAllowed, canView, sanitizeData, type ApplicationState, type Actor } from '../../src/shared/domain.js'

const client: Actor = { id: 'c1', name: 'ООО Тест', role: 'client' }
const other: Actor = { id: 'c2', name: 'ООО Другой', role: 'client' }
const expert: Actor = { id: 'e1', name: 'Эксперт', role: 'expert' }
const expert2: Actor = { id: 'e2', name: 'Эксперт 2', role: 'expert' }
const manager: Actor = { id: 'm1', name: 'Менеджер', role: 'manager' }

const base = (patch: Partial<ApplicationState> = {}): ApplicationState => ({
  id: 'a', workflowId: 'w', appNumber: 1, status: 'draft', title: 'T', taskType: 'heavy', typeCode: '2', data: {},
  client: { id: 'c1', name: 'ООО Тест' }, manager: null, expert: null, amount: null, invoiceNumber: null, fsaNumber: null,
  certificateNumber: null, rejectionReason: null, createdAt: '', updatedAt: '', history: [], ...patch
})

test('client can submit only own draft', () => {
  assert.doesNotThrow(() => assertAllowed(base(), { type: 'submit', actor: client }))
  assert.throws(() => assertAllowed(base(), { type: 'submit', actor: other }), /свои/)
  assert.throws(() => assertAllowed(base({ status: 'in_progress' }), { type: 'submit', actor: client }))
})

test('expert takes only unassigned applications in work', () => {
  const s = base({ status: 'in_progress' })
  assert.deepEqual(allowedCommands(s, expert).includes('takeInWork'), true)
  const taken = base({ status: 'in_progress', expert: { id: 'e1', name: 'Эксперт' } })
  assert.throws(() => assertAllowed(taken, { type: 'takeInWork', actor: expert2 }), /закреплена/)
  assert.throws(() => assertAllowed(taken, { type: 'approve', actor: expert2 }))
  assert.doesNotThrow(() => assertAllowed(taken, { type: 'approve', actor: expert }))
})

test('FSA requires an expert, certificate requires approval', () => {
  assert.throws(() => assertAllowed(base({ status: 'in_progress' }), { type: 'sendToFsa', actor: manager }), /эксперт/)
  assert.throws(() => assertAllowed(base({ status: 'pending' }), { type: 'issueCertificate', actor: manager }), /подтверждённой/)
  assert.doesNotThrow(() => assertAllowed(base({ status: 'approved' }), { type: 'issueCertificate', actor: manager }))
})

test('completed applications are frozen', () => {
  const s = base({ status: 'completed' })
  assert.deepEqual(allowedCommands(s, manager), [])
})

test('reject needs a reason', () => {
  const s = base({ status: 'pending', expert: { id: 'e1', name: 'Эксперт' } })
  assert.throws(() => assertAllowed(s, { type: 'reject', actor: expert, reason: '  ' }), /причину/)
})

test('visibility by role', () => {
  const s = base({ status: 'in_progress' })
  assert.equal(canView(s, client), true)
  assert.equal(canView(s, other), false)
  assert.equal(canView(s, expert), true)
  assert.equal(canView(base({ status: 'in_progress', expert: { id: 'e2', name: 'x' } }), expert), false)
})

test('protected fields cannot be set through form data', () => {
  const d = sanitizeData({ title: 'x', status: 'completed', expertId: 'e1', amount: 0 })
  assert.deepEqual(d, { title: 'x' })
})

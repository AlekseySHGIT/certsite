import { describe, it, expect } from 'vitest'
import { allowedActions, assertAllowed, canView, toRuleState } from '@/domain/workflowRules'

const client = { id: 2, name: 'ООО «Ромашка»', role: 'client' }
const expert = { id: 4, name: 'Петр Николаевич', role: 'expert' }
const manager = { id: 1, name: 'Мария Иванова', role: 'manager' }

describe('Feature: правила жизненного цикла заявки (демо-режим = те же правила, что в Temporal)', () => {
  it('клиент видит кнопку «Отправить в работу» только у своего черновика', () => {
    expect(allowedActions({ status: 'draft', clientId: 2, title: 'T' }, client)).toContain('submit')
    expect(allowedActions({ status: 'draft', clientId: 7, title: 'T' }, client)).not.toContain('submit')
  })
  it('эксперт берёт в работу свободную заявку, а утверждает только свою', () => {
    const free = { status: 'in_progress', clientId: 2, title: 'T' }
    expect(allowedActions(free, expert)).toEqual(['takeInWork'])
    const mine = { ...free, expertId: 4, expert: 'Петр Николаевич' }
    expect(allowedActions(mine, expert)).toEqual(expect.arrayContaining(['approve', 'reject']))
  })
  it('в FSA нельзя без эксперта', () => {
    expect(() => assertAllowed(toRuleState({ status: 'in_progress', title: 'T' }), 'sendToFsa', manager)).toThrow('эксперт')
  })
  it('клиент видит только свои заявки', () => {
    expect(canView({ clientId: 2 }, client)).toBe(true)
    expect(canView({ clientId: 3 }, client)).toBe(false)
    expect(canView({ clientId: 3 }, manager)).toBe(true)
  })
})

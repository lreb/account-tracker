import { describe, expect, it } from 'vitest'
import { addDays } from 'date-fns'

import type { Account, Transaction } from '@/types'
import {
  getAvailableCredit,
  getCreditCardBillingDates,
  getCreditCardBillingNotices,
  getCreditCardOutstandingBalance,
  getCreditCardPeriodTotals,
  getCreditUtilizationPercent,
  isCreditCardAccount,
} from './credit-cards'

const CARD: Account = {
  id: 'card-1',
  name: 'Visa',
  type: 'liability',
  subtype: 'credit-card',
  openingBalance: -50_000,
  currency: 'USD',
  creditLimit: 100_000,
  statementClosingDay: 15,
  paymentDueDay: 25,
}

function tx(overrides: Partial<Transaction>): Transaction {
  return {
    id: crypto.randomUUID(),
    type: 'expense',
    amount: 10_000,
    date: '2026-06-10T12:00:00.000Z',
    categoryId: 'food',
    accountId: CARD.id,
    description: 'Purchase',
    status: 'cleared',
    currency: 'USD',
    ...overrides,
  }
}

describe('credit-card helpers', () => {
  it('identifies credit-card liability subtypes only', () => {
    expect(isCreditCardAccount(CARD)).toBe(true)
    expect(isCreditCardAccount({ ...CARD, type: 'asset' })).toBe(false)
    expect(isCreditCardAccount({ ...CARD, subtype: 'personal-loan' })).toBe(false)
  })

  it('derives debt, available credit and utilization from signed balance', () => {
    expect(getCreditCardOutstandingBalance(CARD, -25_000)).toBe(25_000)
    expect(getAvailableCredit(CARD, -25_000)).toBe(75_000)
    expect(getCreditUtilizationPercent(CARD, -25_000)).toBe(25)
    expect(getAvailableCredit(CARD, -150_000)).toBe(0)
  })

  it('calculates independent upcoming billing dates with month-end clamping', () => {
    const dates = getCreditCardBillingDates({ ...CARD, statementClosingDay: 31 }, new Date(2026, 1, 10))
    expect(dates.statementClosingDate).toEqual(new Date(2026, 1, 28))
    expect(dates.statementDaysRemaining).toBe(18)
  })

  it('separates purchases from payments in a reporting range', () => {
    const totals = getCreditCardPeriodTotals(
      CARD,
      [
        tx({ amount: 20_000 }),
        tx({ type: 'income', amount: 5_000 }),
        tx({ type: 'transfer', amount: 12_000, toAccountId: CARD.id }),
        tx({ type: 'transfer', amount: 99_000, toAccountId: CARD.id, status: 'cancelled' }),
      ],
      new Date('2026-06-01T00:00:00.000Z'),
      new Date('2026-06-30T23:59:59.999Z'),
    )
    expect(totals.purchases).toBe(20_000)
    expect(totals.payments).toBe(12_000)
  })

  it('creates approaching and overdue notices without duplicating event identity', () => {
    const soon = getCreditCardBillingNotices(CARD, -25_000, new Date(2026, 5, 20), 7)
    expect(soon[0]).toMatchObject({ eventType: 'due-soon', cycleKey: 'payment-2026-06-25', daysRemaining: 5 })

    const overdue = getCreditCardBillingNotices(CARD, -25_000, addDays(new Date(2026, 5, 25), 3), 7)
    expect(overdue.some((notice) => notice.eventType === 'overdue')).toBe(true)
    expect(new Set(overdue.map((notice) => notice.cycleKey)).size).toBe(overdue.length)
  })
})

import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/db'
import { getBudgetUsage } from './budgets'
import type { Budget, Transaction } from '@/types'

const REF = new Date(2026, 5, 15, 12, 0, 0) // June 15 2026, local time
const IN_JUNE = new Date(2026, 5, 10, 12, 0, 0).toISOString()
const IN_MAY = new Date(2026, 4, 10, 12, 0, 0).toISOString()

const budget: Budget = {
  id: 'b1',
  categoryId: 'food',
  amount: 10_000,
  period: 'monthly',
  rollover: false,
  startDate: new Date(2026, 0, 1).toISOString(),
  currency: 'USD',
}

function makeTx(overrides: Partial<Transaction>): Transaction {
  return {
    id: crypto.randomUUID(),
    type: 'expense',
    amount: 1_000,
    date: IN_JUNE,
    categoryId: 'food',
    accountId: 'acc-usd',
    description: '',
    status: 'cleared',
    currency: 'USD',
    ...overrides,
  }
}

describe('getBudgetUsage', () => {
  beforeEach(async () => {
    await db.transactions.clear()
  })

  it('sums expenses of the budget category in the period', async () => {
    await db.transactions.bulkAdd([
      makeTx({ amount: 2_500 }),
      makeTx({ amount: 1_500 }),
      makeTx({ amount: 9_999, categoryId: 'other' }),
      makeTx({ amount: 9_999, type: 'income' }),
      makeTx({ amount: 9_999, date: IN_MAY }),
    ])

    const usage = await getBudgetUsage(budget, undefined, REF)

    expect(usage.spent).toBe(4_000)
    expect(usage.limit).toBe(10_000)
    expect(usage.percent).toBe(40)
  })

  it('ignores cancelled expenses', async () => {
    await db.transactions.bulkAdd([
      makeTx({ amount: 2_000 }),
      makeTx({ amount: 5_000, status: 'cancelled' }),
    ])

    const usage = await getBudgetUsage(budget, undefined, REF)

    expect(usage.spent).toBe(2_000)
    expect(usage.percent).toBe(20)
  })

  it('ignores cancelled expenses of the previous period when computing rollover', async () => {
    await db.transactions.bulkAdd([
      makeTx({ amount: 4_000, date: IN_MAY }),
      makeTx({ amount: 6_000, date: IN_MAY, status: 'cancelled' }),
    ])

    const usage = await getBudgetUsage({ ...budget, rollover: true }, undefined, REF)

    expect(usage.rolloverAmount).toBe(6_000)
    expect(usage.limit).toBe(16_000)
  })

  it('converts foreign-currency expenses to base currency', async () => {
    await db.transactions.bulkAdd([
      makeTx({ amount: 1_000 }),
      makeTx({ amount: 20_000, accountId: 'acc-mxn', currency: 'MXN', exchangeRate: 0.05 }),
    ])

    const usage = await getBudgetUsage(budget, undefined, REF)

    expect(usage.spent).toBe(2_000)
    expect(usage.percent).toBe(20)
  })
})

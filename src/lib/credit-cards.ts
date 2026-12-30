import {
  addMonths,
  differenceInCalendarDays,
  endOfMonth,
  format,
  isSameDay,
  startOfDay,
} from 'date-fns'
import type { Account, CreditCardNotificationEventType, Transaction } from '@/types'
import { getAccountBalanceAtDate, isTransactionForAccount } from '@/lib/balance-sheet'

export const CREDIT_CARD_SUBTYPE = 'credit-card'

export function isCreditCardAccount(account?: Pick<Account, 'type' | 'subtype'> | null): boolean {
  return account?.type === 'liability' && account.subtype === CREDIT_CARD_SUBTYPE
}

export function getCreditCardOutstandingBalance(account: Account, signedBalance: number): number {
  if (!isCreditCardAccount(account)) return 0
  return Math.max(0, -signedBalance)
}

export function getAvailableCredit(account: Account, signedBalance: number): number {
  return Math.max(0, (account.creditLimit ?? 0) - getCreditCardOutstandingBalance(account, signedBalance))
}

export function getCreditUtilizationPercent(account: Account, signedBalance: number): number {
  if (!account.creditLimit || account.creditLimit <= 0) return 0
  return (getCreditCardOutstandingBalance(account, signedBalance) / account.creditLimit) * 100
}

function clampDay(year: number, month: number, day: number): Date {
  const monthEnd = endOfMonth(new Date(year, month, 1)).getDate()
  return new Date(year, month, Math.min(Math.max(day, 1), monthEnd))
}

function nextDayOfMonth(day: number, now: Date): Date {
  const today = startOfDay(now)
  let candidate = clampDay(today.getFullYear(), today.getMonth(), day)
  if (candidate < today) {
    const nextMonth = addMonths(today, 1)
    candidate = clampDay(nextMonth.getFullYear(), nextMonth.getMonth(), day)
  }
  return candidate
}

export interface CreditCardBillingDates {
  statementClosingDate: Date | null
  paymentDueDate: Date | null
  statementDaysRemaining: number | null
  paymentDaysRemaining: number | null
}

export function getCreditCardBillingDates(account: Account, now = new Date()): CreditCardBillingDates {
  if (!isCreditCardAccount(account)) {
    return {
      statementClosingDate: null,
      paymentDueDate: null,
      statementDaysRemaining: null,
      paymentDaysRemaining: null,
    }
  }

  const statementClosingDate = account.statementClosingDay
    ? nextDayOfMonth(account.statementClosingDay, now)
    : null
  const paymentDueDate = account.paymentDueDay
    ? nextDayOfMonth(account.paymentDueDay, now)
    : null

  return {
    statementClosingDate,
    paymentDueDate,
    statementDaysRemaining: statementClosingDate
      ? differenceInCalendarDays(statementClosingDate, startOfDay(now))
      : null,
    paymentDaysRemaining: paymentDueDate
      ? differenceInCalendarDays(paymentDueDate, startOfDay(now))
      : null,
  }
}

export interface CreditCardPeriodTotals {
  purchases: number
  payments: number
}

export function getCreditCardPeriodTotals(
  account: Account,
  transactions: Transaction[],
  from: Date,
  to: Date,
): CreditCardPeriodTotals {
  const fromTime = from.getTime()
  const toTime = to.getTime()
  return transactions.reduce<CreditCardPeriodTotals>((totals, tx) => {
    if (tx.status === 'cancelled') return totals
    const date = new Date(tx.date).getTime()
    if (date < fromTime || date > toTime) return totals

    if (tx.type === 'expense' && tx.accountId === account.id) totals.purchases += tx.amount
    if (tx.type === 'transfer' && tx.toAccountId === account.id) {
      totals.payments += tx.originalAmount ?? tx.amount
    }
    return totals
  }, { purchases: 0, payments: 0 })
}

export interface CreditCardBillingNotice {
  eventType: CreditCardNotificationEventType
  cycleKey: string
  daysRemaining: number
}

export function getCreditCardBillingNotices(
  account: Account,
  signedBalance: number,
  now = new Date(),
  leadDays = 7,
): CreditCardBillingNotice[] {
  if (!isCreditCardAccount(account)) return []
  const dates = getCreditCardBillingDates(account, now)
  const notices: CreditCardBillingNotice[] = []

  if (dates.statementClosingDate && dates.statementDaysRemaining !== null) {
    const cycleKey = `statement-${format(dates.statementClosingDate, 'yyyy-MM-dd')}`
    if (dates.statementDaysRemaining === 0) notices.push({ eventType: 'closing-today', cycleKey, daysRemaining: 0 })
    else if (dates.statementDaysRemaining > 0 && dates.statementDaysRemaining <= leadDays) {
      notices.push({ eventType: 'closing-soon', cycleKey, daysRemaining: dates.statementDaysRemaining })
    }
  }

  if (dates.paymentDueDate && dates.paymentDaysRemaining !== null) {
    const currentDueDate = account.paymentDueDay
      ? clampDay(now.getFullYear(), now.getMonth(), account.paymentDueDay)
      : dates.paymentDueDate
    const currentDueDays = currentDueDate
      ? differenceInCalendarDays(currentDueDate, startOfDay(now))
      : dates.paymentDaysRemaining
    const cycleKey = `payment-${currentDueDate ? format(currentDueDate, 'yyyy-MM-dd') : format(dates.paymentDueDate, 'yyyy-MM-dd')}`
    const outstanding = getCreditCardOutstandingBalance(account, signedBalance)
    if (currentDueDays === 0) notices.push({ eventType: 'due-today', cycleKey, daysRemaining: 0 })
    else if (currentDueDays > 0 && currentDueDays <= leadDays) {
      notices.push({ eventType: 'due-soon', cycleKey, daysRemaining: currentDueDays })
    } else if (currentDueDays < 0 && outstanding > 0) {
      notices.push({ eventType: 'overdue', cycleKey, daysRemaining: currentDueDays })
    }
  }

  return notices
}

export function getCreditCardBalanceFromTransactions(account: Account, transactions: Transaction[]): number {
  return getAccountBalanceAtDate(
    account,
    transactions.filter((tx) => isTransactionForAccount(tx, account.id)),
    new Date(),
  )
}

export function isSameBillingDay(date: Date, day: number): boolean {
  return isSameDay(date, clampDay(date.getFullYear(), date.getMonth(), day))
}

import { useMemo, useState } from 'react'
import { endOfMonth, format, startOfMonth } from 'date-fns'
import { useTranslation } from 'react-i18next'

import type { Account, Transaction } from '@/types'
import { getCreditCardBillingDates, getCreditCardPeriodTotals, getAvailableCredit, getCreditCardOutstandingBalance, getCreditUtilizationPercent, isCreditCardAccount } from '@/lib/credit-cards'
import { formatCurrency } from '@/lib/currency'
import { useBalancesStore } from '@/stores/balances.store'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

interface CreditCardReportProps {
  accounts: Account[]
  transactions: Transaction[]
}

export function CreditCardReport({ accounts, transactions }: CreditCardReportProps) {
  const { t } = useTranslation()
  const { balances } = useBalancesStore()
  const cards = useMemo(() => accounts.filter(isCreditCardAccount), [accounts])
  const [filterAccount, setFilterAccount] = useState('all')
  const [from, setFrom] = useState(format(startOfMonth(new Date()), 'yyyy-MM-dd'))
  const [to, setTo] = useState(format(endOfMonth(new Date()), 'yyyy-MM-dd'))

  const selectedCards = filterAccount === 'all'
    ? cards
    : cards.filter((card) => card.id === filterAccount)
  const range = useMemo(
    () => ({ from: new Date(`${from}T00:00:00`), to: new Date(`${to}T23:59:59.999`) }),
    [from, to],
  )

  const rows = selectedCards.map((card) => {
    const signedBalance = balances.get(card.id) ?? card.openingBalance
    return {
      card,
      signedBalance,
      outstanding: getCreditCardOutstandingBalance(card, signedBalance),
      available: getAvailableCredit(card, signedBalance),
      utilization: getCreditUtilizationPercent(card, signedBalance),
      dates: getCreditCardBillingDates(card),
      totals: getCreditCardPeriodTotals(card, transactions, range.from, range.to),
    }
  })

  const totalsByCurrency = rows.reduce((map, row) => {
    const current = map.get(row.card.currency) ?? { purchases: 0, payments: 0 }
    current.purchases += row.totals.purchases
    current.payments += row.totals.payments
    map.set(row.card.currency, current)
    return map
  }, new Map<string, { purchases: number; payments: number }>())

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border bg-white p-4 shadow-sm space-y-3">
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1">
            <Label htmlFor="credit-card-report-account">{t('creditCard.allCards')}</Label>
            <select id="credit-card-report-account" value={filterAccount} onChange={(event) => setFilterAccount(event.target.value)} className="h-9 w-full rounded-md border bg-white px-3 text-sm">
              <option value="all">{t('creditCard.allCards')}</option>
              {cards.map((card) => <option key={card.id} value={card.id}>{card.name}</option>)}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="credit-card-report-from">{t('reports.from')}</Label>
            <Input id="credit-card-report-from" type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="credit-card-report-to">{t('reports.to')}</Label>
            <Input id="credit-card-report-to" type="date" value={to} onChange={(event) => setTo(event.target.value)} min={from} />
          </div>
        </div>
      </div>

      {cards.length === 0 ? (
        <div className="rounded-2xl border border-dashed bg-white p-8 text-center text-sm text-gray-500">{t('reports.noData')}</div>
      ) : (
        <>
          <div className="rounded-2xl border bg-white p-4 shadow-sm space-y-2">
            <p className="text-xs uppercase tracking-wide text-gray-500">{t('creditCard.reportTotals')}</p>
            {Array.from(totalsByCurrency, ([currency, totals]) => (
              <div key={currency} className="grid grid-cols-2 gap-3 text-sm">
                <span className="text-red-500">{t('creditCard.purchases')}: {formatCurrency(totals.purchases, currency)}</span>
                <span className="text-green-600">{t('creditCard.payments')}: {formatCurrency(totals.payments, currency)}</span>
              </div>
            ))}
          </div>
          <div className="space-y-3">
            {rows.map(({ card, outstanding, available, utilization, dates, totals }) => (
              <article key={card.id} className="rounded-2xl border bg-white p-4 shadow-sm space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="font-semibold text-gray-900">{card.name}</h2>
                  <span className="text-xs text-gray-500">{card.currency}</span>
                </div>
                <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                  <div><p className="text-xs text-gray-500">{t('creditCard.outstandingBalance')}</p><p className="font-semibold">{formatCurrency(outstanding, card.currency)}</p></div>
                  <div><p className="text-xs text-gray-500">{t('creditCard.creditLimit')}</p><p className="font-semibold">{formatCurrency(card.creditLimit ?? 0, card.currency)}</p></div>
                  <div><p className="text-xs text-gray-500">{t('creditCard.availableCredit')}</p><p className="font-semibold">{formatCurrency(available, card.currency)}</p></div>
                  <div><p className="text-xs text-gray-500">{t('creditCard.utilization')}</p><p className="font-semibold">{utilization.toFixed(1)}%</p></div>
                </div>
                <div className="grid grid-cols-2 gap-3 border-t pt-3 text-xs text-gray-600">
                  <span>{t('creditCard.nextClosing', { date: dates.statementClosingDate ? format(dates.statementClosingDate, 'PP') : t('balanceSheet.unavailable'), days: dates.statementDaysRemaining ?? t('balanceSheet.unavailable') })}</span>
                  <span>{t('creditCard.nextDue', { date: dates.paymentDueDate ? format(dates.paymentDueDate, 'PP') : t('balanceSheet.unavailable'), days: dates.paymentDaysRemaining ?? t('balanceSheet.unavailable') })}</span>
                  <span>{t('creditCard.purchases')}: {formatCurrency(totals.purchases, card.currency)}</span>
                  <span>{t('creditCard.payments')}: {formatCurrency(totals.payments, card.currency)}</span>
                </div>
              </article>
            ))}
          </div>
        </>
      )}
    </div>
  )
}

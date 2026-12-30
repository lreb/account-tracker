import { useEffect, useMemo } from 'react'
import { format } from 'date-fns'
import { AlertTriangle, CalendarClock, CreditCard } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type { Account } from '@/types'
import { formatCurrency } from '@/lib/currency'
import {
  getAvailableCredit,
  getCreditCardBillingDates,
  getCreditCardBillingNotices,
  getCreditCardOutstandingBalance,
  getCreditUtilizationPercent,
  isCreditCardAccount,
} from '@/lib/credit-cards'
import { useCreditCardNotificationsStore } from '@/stores/credit-card-notifications.store'
import { useSettingsStore } from '@/stores/settings.store'

interface CreditCardSummaryProps {
  account: Account
  signedBalance: number
  compact?: boolean
}

export default function CreditCardSummary({ account, signedBalance, compact = false }: CreditCardSummaryProps) {
  const { t } = useTranslation()
  const { creditCardNotificationsEnabled, creditCardNotificationLeadDays } = useSettingsStore()
  const { load, record } = useCreditCardNotificationsStore()
  const now = useMemo(() => new Date(), [])
  const isCard = isCreditCardAccount(account)

  const dates = useMemo(() => getCreditCardBillingDates(account, now), [account, now])
  const outstanding = getCreditCardOutstandingBalance(account, signedBalance)
  const available = getAvailableCredit(account, signedBalance)
  const utilization = getCreditUtilizationPercent(account, signedBalance)
  const notices = useMemo(() => creditCardNotificationsEnabled
    ? getCreditCardBillingNotices(account, signedBalance, now, creditCardNotificationLeadDays)
    : [], [account, signedBalance, now, creditCardNotificationsEnabled, creditCardNotificationLeadDays])

  useEffect(() => {
    if (!isCard) return
    void load()
    for (const notice of notices) {
      void record({
        id: `${account.id}:${notice.cycleKey}:${notice.eventType}`,
        accountId: account.id,
        cycleKey: notice.cycleKey,
        eventType: notice.eventType,
        createdAt: new Date().toISOString(),
      })
    }
  }, [account.id, isCard, load, record, notices])

  if (!isCard) return null

  return (
    <section className={`rounded-2xl border border-indigo-100 bg-indigo-50/60 ${compact ? 'p-3' : 'p-4'} space-y-3`}>
      <div className="flex items-center gap-2">
        <CreditCard size={16} className="text-indigo-600" />
        <h2 className="text-sm font-semibold text-indigo-950">
          {t('creditCard.summaryTitle', { account: account.name })}
        </h2>
      </div>

      <div className="grid grid-cols-2 gap-3 text-sm">
        <div>
          <p className="text-xs text-indigo-700">{t('creditCard.outstandingBalance')}</p>
          <p className="font-bold tabular-nums">{formatCurrency(outstanding, account.currency)}</p>
        </div>
        <div>
          <p className="text-xs text-indigo-700">{t('creditCard.availableCredit')}</p>
          <p className="font-bold tabular-nums">{formatCurrency(available, account.currency)}</p>
        </div>
        <div>
          <p className="text-xs text-indigo-700">{t('creditCard.creditLimit')}</p>
          <p className="font-semibold tabular-nums">{formatCurrency(account.creditLimit ?? 0, account.currency)}</p>
        </div>
        <div>
          <p className="text-xs text-indigo-700">{t('creditCard.utilization')}</p>
          <p className="font-semibold tabular-nums">{utilization.toFixed(1)}%</p>
        </div>
      </div>

      <div className="grid gap-1 text-xs text-indigo-900">
        {dates.statementClosingDate && (
          <div className="flex items-center gap-1.5">
            <CalendarClock size={13} />
            <span>{t('creditCard.nextClosing', { date: format(dates.statementClosingDate, 'PP'), days: dates.statementDaysRemaining })}</span>
          </div>
        )}
        {dates.paymentDueDate && (
          <div className="flex items-center gap-1.5">
            <CalendarClock size={13} />
            <span>{t('creditCard.nextDue', { date: format(dates.paymentDueDate, 'PP'), days: dates.paymentDaysRemaining })}</span>
          </div>
        )}
      </div>

      {notices.length > 0 && (
        <div className="space-y-1.5" role="status">
          {notices.map((notice) => (
            <div key={`${notice.cycleKey}:${notice.eventType}`} className={`flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs ${notice.eventType === 'overdue' ? 'bg-red-100 text-red-800' : 'bg-amber-100 text-amber-800'}`}>
              <AlertTriangle size={14} className="shrink-0" />
              <span>{t(`creditCard.notifications.${notice.eventType}`, { days: Math.abs(notice.daysRemaining) })}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

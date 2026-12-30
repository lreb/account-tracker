import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { Globe, ArrowLeft, BarChart3, Bell } from 'lucide-react'
import i18n from '@/i18n'

import { useSettingsStore } from '@/stores/settings.store'
import { initAnalytics } from '@/lib/analytics'
import { COMMON_CURRENCIES } from '@/constants/currencies'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

export default function PreferencesPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const {
    saveSetting,
    language,
    baseCurrency,
    analyticsEnabled,
    creditCardNotificationsEnabled,
    creditCardNotificationLeadDays,
  } = useSettingsStore()

  async function handleLanguageChange(lang: string) {
    await saveSetting('language', lang)
    await i18n.changeLanguage(lang)
  }

  async function handleBaseCurrencyChange(currency: string) {
    const nextCurrency = (currency || 'USD').toUpperCase()
    await saveSetting('baseCurrency', nextCurrency)
    toast.success(t('common.saved'))
  }

  async function handleAnalyticsToggle(next: boolean) {
    await saveSetting('analyticsEnabled', next ? '1' : '0')
    initAnalytics(next)
  }

  async function handleCreditCardNotificationsToggle(next: boolean) {
    await saveSetting('creditCardNotificationsEnabled', next ? '1' : '0')
  }

  async function handleCreditCardLeadDaysChange(value: string) {
    const days = Math.min(30, Math.max(0, Math.round(Number(value) || 0)))
    await saveSetting('creditCardNotificationLeadDays', String(days))
  }

  return (
    <div className="p-4 pb-24 space-y-4">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-muted"
          aria-label={t('common.back', { defaultValue: 'Back' })}
        >
          <ArrowLeft className="h-4 w-4" />
        </button>
        <h1 className="text-xl font-bold">{t('settings.preferencesTitle')}</h1>
      </div>

      {/* ── Language section ─────────────────────────────────────────────── */}
      <div className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-widest text-gray-400 px-1">{t('settings.sectionLanguage')}</p>
        <div className="rounded-2xl border divide-y overflow-hidden bg-white">
          {(['en', 'es'] as const).map((lang) => (
            <button
              key={lang}
              type="button"
              onClick={() => handleLanguageChange(lang)}
              className="flex w-full items-center gap-3 px-4 py-3 hover:bg-gray-50 transition-colors"
            >
              <Globe size={18} className="text-gray-500 shrink-0" />
              <span className="flex-1 text-left text-sm font-medium">
                {lang === 'en' ? t('settings.languageEnglish') : t('settings.languageSpanish')}
              </span>
              {language === lang && (
                <span className="h-2 w-2 rounded-full bg-indigo-500 shrink-0" />
              )}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-widest text-gray-400 px-1">{t('settings.sectionCreditCardNotifications')}</p>
        <div className="space-y-3 rounded-2xl border bg-white p-3">
          <button
            type="button"
            role="switch"
            aria-checked={creditCardNotificationsEnabled}
            onClick={() => { void handleCreditCardNotificationsToggle(!creditCardNotificationsEnabled) }}
            className="flex w-full items-center gap-3 text-left"
          >
            <Bell size={18} className="text-gray-500 shrink-0" />
            <span className="flex-1 min-w-0">
              <Label className="cursor-pointer block truncate">{t('settings.creditCardNotificationsTitle')}</Label>
              <span className="mt-0.5 block text-xs font-normal leading-snug text-gray-500">{t('settings.creditCardNotificationsDescription')}</span>
            </span>
            <span className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full ${creditCardNotificationsEnabled ? 'bg-indigo-600' : 'bg-gray-200'}`}>
              <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow ${creditCardNotificationsEnabled ? 'translate-x-4' : 'translate-x-0.5'}`} />
            </span>
          </button>
          <div className="space-y-1">
            <Label htmlFor="credit-card-notification-lead-days">{t('settings.creditCardNotificationLeadDays')}</Label>
            <input
              id="credit-card-notification-lead-days"
              type="number"
              min="0"
              max="30"
              value={creditCardNotificationLeadDays}
              onChange={(event) => { void handleCreditCardLeadDaysChange(event.target.value) }}
              className="h-9 w-full rounded-md border bg-white px-3 text-sm"
            />
          </div>
        </div>
      </div>

      {/* ── Base currency section ───────────────────────────────────────── */}
      <div className="space-y-6">
        <p className="text-xs font-semibold uppercase tracking-widest text-gray-400 px-1">{t('settings.baseCurrency')}</p>
        <div className="rounded-2xl border overflow-hidden bg-white p-3">
          <Select
            value={baseCurrency || 'USD'}
            onValueChange={(v) => { void handleBaseCurrencyChange(v ?? 'USD') }}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {COMMON_CURRENCIES.map(({ code, label }) => (
                <SelectItem key={code} value={code}>{label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* ── Usage analytics section ─────────────────────────────────────── */}
      <div className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-widest text-gray-400 px-1">{t('settings.sectionAnalytics')}</p>
        <button
          type="button"
          role="switch"
          aria-checked={analyticsEnabled}
          onClick={() => { void handleAnalyticsToggle(!analyticsEnabled) }}
          className="flex w-full items-center gap-3 rounded-2xl border bg-white px-4 py-3 text-left transition-colors hover:bg-gray-50"
        >
          <BarChart3 size={18} className="text-gray-500 shrink-0" />
          <span className="flex-1 min-w-0">
            <Label className="cursor-pointer block truncate">{t('settings.analyticsTitle')}</Label>
            <span className="mt-0.5 block text-xs font-normal leading-snug text-gray-500">
              {t('settings.analyticsDescription')}
            </span>
          </span>
          <span
            className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
              analyticsEnabled ? 'bg-indigo-600' : 'bg-gray-200'
            }`}
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                analyticsEnabled ? 'translate-x-4' : 'translate-x-0.5'
              }`}
            />
          </span>
        </button>
      </div>
    </div>
  )
}

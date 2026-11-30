import { useRef, useState, type ChangeEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { format } from 'date-fns'
import { toast } from 'sonner'
import i18n from '@/i18n'
import {
  Download, Upload, Table2, FileJson, CloudUpload, ArrowLeft,
} from 'lucide-react'

import { db } from '@/db'
import { createDefaultAccount } from '@/lib/accounts'
import { useTransactionsStore } from '@/stores/transactions.store'
import { useAccountsStore } from '@/stores/accounts.store'
import { useCategoriesStore } from '@/stores/categories.store'
import { useLabelsStore } from '@/stores/labels.store'
import { useBudgetsStore } from '@/stores/budgets.store'
import { useVehiclesStore } from '@/stores/vehicles.store'
import { useSettingsStore } from '@/stores/settings.store'
import { useExchangeRatesStore } from '@/stores/exchange-rates.store'
import { exportTransactionsCsv, parseTransactionsCsv } from '@/lib/csv'
import { trackEvent } from '@/lib/analytics'
import {
  buildFullBackup, downloadBackupFile,
  parseBackupFile, restoreFromBackup, resetApp,
} from '@/lib/backup'
import { COMMON_CURRENCIES } from '@/constants/currencies'
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
  DialogFooter, DialogDescription,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

export default function ImportExportPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { transactions, load: loadTransactions } = useTransactionsStore()
  const { accounts, load: loadAccounts } = useAccountsStore()
  const { categories, load: loadCategories } = useCategoriesStore()
  const { labels, load: loadLabels } = useLabelsStore()
  const { load: loadBudgets } = useBudgetsStore()
  const { load: loadVehicles } = useVehiclesStore()
  const { load: loadSettings, saveSetting, language, baseCurrency } = useSettingsStore()
  const { load: loadExchangeRates } = useExchangeRatesStore()
  const importRef = useRef<HTMLInputElement>(null)
  const jsonImportRef = useRef<HTMLInputElement>(null)

  const [isBusy, setIsBusy] = useState(false)
  const [confirmRestore, setConfirmRestore] = useState<null | (() => Promise<void>)>(null)
  const [confirmReset, setConfirmReset] = useState(false)
  const [postResetSetupOpen, setPostResetSetupOpen] = useState(false)
  const [postResetLanguage, setPostResetLanguage] = useState<'en' | 'es'>('en')
  const [postResetCurrency, setPostResetCurrency] = useState('USD')

  async function reloadAll() {
    await Promise.all([
      loadTransactions(), loadAccounts(), loadCategories(),
      loadLabels(), loadBudgets(), loadVehicles(),
      loadSettings(), loadExchangeRates(),
    ])
  }

  // ── CSV Export ─────────────────────────────────────────────────────────────
  function handleCsvExport() {
    if (transactions.length === 0) { toast.error(t('settings.noDataToExport')); return }
    const filename = `transactions_${format(new Date(), 'yyyy-MM-dd')}.csv`
    exportTransactionsCsv(transactions, accounts, labels, filename)
    trackEvent('export_completed', { format: 'csv' })
    toast.success(t('settings.exportSuccess', { count: transactions.length }))
  }

  // ── CSV Import ─────────────────────────────────────────────────────────────
  function handleImportChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = async (ev) => {
      try {
        const text = ev.target?.result as string
        const {
          imported, skipped, errors,
          accountsToCreate, categoriesToCreate, labelsToCreate,
        } = parseTransactionsCsv(text, accounts, labels, categories)
        const existingIds = new Set(transactions.map((tx) => tx.id))
        const newTxs = imported.filter((tx) => !existingIds.has(tx.id))
        const duplicates = imported.length - newTxs.length
        if (newTxs.length > 0 || accountsToCreate.length > 0 || categoriesToCreate.length > 0 || labelsToCreate.length > 0) {
          await db.transaction('rw', db.accounts, db.categories, db.labels, db.transactions, async () => {
            if (accountsToCreate.length > 0) await db.accounts.bulkPut(accountsToCreate)
            if (categoriesToCreate.length > 0) await db.categories.bulkPut(categoriesToCreate)
            if (labelsToCreate.length > 0) await db.labels.bulkPut(labelsToCreate)
            if (newTxs.length > 0) await db.transactions.bulkPut(newTxs)
          })
          await Promise.all([loadAccounts(), loadCategories(), loadLabels(), loadTransactions()])
        }
        if (newTxs.length > 0) {
          const extrasSummary = t('settings.csvImportCreatedRefs', { accounts: accountsToCreate.length, categories: categoriesToCreate.length, labels: labelsToCreate.length })
          const duplicateSummary = duplicates > 0 ? ` ${t('settings.csvImportDuplicates', { count: duplicates })}` : ''
          trackEvent('import_completed', { format: 'csv', count: newTxs.length })
          toast.success(`${t('settings.csvImportSuccess', { count: newTxs.length })} ${extrasSummary}${duplicateSummary}`.trim())
        } else if (duplicates > 0) {
          toast.error(t('settings.csvImportDuplicatesOnly', { count: duplicates }))
        }
        if (skipped > 0) { toast.error(t('settings.csvImportSkipped', { skipped })); console.warn('CSV import skipped rows:', errors) }
        if (newTxs.length === 0 && skipped === 0 && errors.length === 0) toast.error(t('settings.csvImportNoRows'))
      } catch (err) {
        console.error(err)
        toast.error(t('settings.csvImportError'))
      } finally {
        e.target.value = ''
      }
    }
    reader.onerror = () => toast.error(t('settings.csvImportError'))
    reader.readAsText(file, 'UTF-8')
  }

  // ── JSON Backup Export ─────────────────────────────────────────────────────
  async function handleJsonExport() {
    if (isBusy) return
    setIsBusy(true)
    try {
      const backup = await buildFullBackup()
      const filename = `expense-backup_${format(new Date(), 'yyyy-MM-dd')}.json`
      downloadBackupFile(backup, filename)
      trackEvent('export_completed', { format: 'json' })
      toast.success(t('settings.jsonExportSuccess'))
    } catch (err) {
      console.error(err)
      toast.error(t('settings.jsonExportError'))
    } finally {
      setIsBusy(false)
    }
  }

  // ── JSON Backup Import ─────────────────────────────────────────────────────
  function handleJsonImportChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = (ev) => {
      try {
        const text = ev.target?.result as string
        const backup = parseBackupFile(text)
        setConfirmRestore(() => async () => {
          setIsBusy(true)
          try {
            await restoreFromBackup(backup)
            await reloadAll()
            trackEvent('import_completed', { format: 'json' })
            toast.success(t('settings.jsonRestoreSuccess'))
          } catch (err) {
            console.error(err)
            toast.error(t('settings.jsonRestoreError'))
          } finally {
            setIsBusy(false)
          }
        })
      } catch (err) {
        console.error(err)
        toast.error(t('settings.jsonImportParseError'))
      } finally {
        e.target.value = ''
      }
    }
    reader.onerror = () => toast.error(t('settings.jsonImportParseError'))
    reader.readAsText(file, 'UTF-8')
  }

  // ── Factory Reset ──────────────────────────────────────────────────────────
  async function handleResetConfirm() {
    setIsBusy(true)
    try {
      await resetApp()
      setConfirmReset(false)
      setPostResetLanguage((language === 'es' ? 'es' : 'en'))
      setPostResetCurrency((baseCurrency || 'USD').toUpperCase())
      setPostResetSetupOpen(true)
    } catch (err) {
      console.error(err)
      toast.error(t('settings.resetError'))
    } finally {
      setIsBusy(false)
    }
  }

  async function handlePostResetSetupSave() {
    setIsBusy(true)
    try {
      await saveSetting('language', postResetLanguage)
      await saveSetting('baseCurrency', postResetCurrency)
      await saveSetting('initialSetupDone', '1')
      await i18n.changeLanguage(postResetLanguage)

      const count = await db.accounts.count()
      if (count === 0) {
        await db.accounts.add(createDefaultAccount(postResetCurrency))
      }

      await reloadAll()
      setPostResetSetupOpen(false)
      toast.success(t('settings.resetSuccess'))
    } catch (err) {
      console.error(err)
      toast.error(t('settings.resetError'))
    } finally {
      setIsBusy(false)
    }
  }

  return (
    <div className="p-4 pb-24 space-y-4">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => navigate('/settings')}
          className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-muted"
          aria-label={t('common.back')}
        >
          <ArrowLeft className="h-4 w-4" />
        </button>
        <h1 className="text-xl font-bold">{t('settings.importExportTitle')}</h1>
      </div>

      {/* ── CSV Data section ─────────────────────────────────────────────── */}
      <div className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-widest text-gray-400 px-1">{t('settings.sectionCsv')}</p>
        <div className="rounded-2xl border divide-y overflow-hidden bg-white">
          <button type="button" onClick={handleCsvExport}
            className="flex w-full items-center gap-3 px-4 py-3 hover:bg-gray-50 transition-colors">
            <Download size={18} className="text-green-600 shrink-0" />
            <div className="flex-1 text-left">
              <p className="text-sm font-medium">{t('settings.exportData')}</p>
              <p className="text-xs text-gray-400">{t('settings.exportCsvTransactions')}</p>
            </div>
            <Table2 size={14} className="text-gray-300" />
          </button>
          <button type="button" onClick={() => importRef.current?.click()}
            className="flex w-full items-center gap-3 px-4 py-3 hover:bg-gray-50 transition-colors">
            <Upload size={18} className="text-indigo-500 shrink-0" />
            <div className="flex-1 text-left">
              <p className="text-sm font-medium">{t('settings.importData')}</p>
              <p className="text-xs text-gray-400">{t('settings.importCsvTransactions')}</p>
            </div>
            <Table2 size={14} className="text-gray-300" />
          </button>
          <input ref={importRef} type="file" accept=".csv,text/csv" className="hidden" onChange={handleImportChange} />
        </div>
      </div>

      {/* ── JSON Backup & Restore section ────────────────────────────────── */}
      <div className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-widest text-gray-400 px-1">{t('settings.sectionBackup')}</p>
        <div className="rounded-2xl border divide-y overflow-hidden bg-white">
          <button type="button" onClick={handleJsonExport} disabled={isBusy}
            className="flex w-full items-center gap-3 px-4 py-3 hover:bg-gray-50 transition-colors disabled:opacity-50">
            <FileJson size={18} className="text-green-600 shrink-0" />
            <div className="flex-1 text-left">
              <p className="text-sm font-medium">{t('settings.jsonExport')}</p>
              <p className="text-xs text-gray-400">{t('settings.jsonExportDesc')}</p>
            </div>
          </button>
          <button type="button" onClick={() => jsonImportRef.current?.click()} disabled={isBusy}
            className="flex w-full items-center gap-3 px-4 py-3 hover:bg-gray-50 transition-colors disabled:opacity-50">
            <Upload size={18} className="text-amber-500 shrink-0" />
            <div className="flex-1 text-left">
              <p className="text-sm font-medium">{t('settings.jsonRestore')}</p>
              <p className="text-xs text-gray-400">{t('settings.jsonRestoreDesc')}</p>
            </div>
          </button>
          <button
            type="button"
            onClick={() => navigate('/settings/google-drive')}
            className="flex w-full items-center gap-3 px-4 py-3 hover:bg-gray-50 transition-colors"
          >
            <CloudUpload size={18} className="text-indigo-500 shrink-0" />
            <div className="flex-1 text-left">
              <p className="text-sm font-medium">{t('settings.googleDriveTitle')}</p>
              <p className="text-xs text-gray-400">{t('settings.driveBackupDesc')}</p>
            </div>
          </button>
          <input ref={jsonImportRef} type="file" accept=".json,application/json" className="hidden" onChange={handleJsonImportChange} />
        </div>
      </div>

      {/* ── Danger Zone ──────────────────────────────────────────────────── */}
      <div className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-widest text-red-400 px-1">{t('settings.sectionDanger')}</p>
        <div className="rounded-2xl border border-red-100 overflow-hidden bg-white">
          <button
            type="button"
            onClick={() => setConfirmReset(true)}
            disabled={isBusy}
            className="flex w-full items-center gap-3 px-4 py-3 hover:bg-red-50 transition-colors disabled:opacity-50"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-red-100 text-red-600 text-base">⚠</span>
            <div className="flex-1 text-left">
              <p className="text-sm font-medium text-red-600">{t('settings.resetApp')}</p>
              <p className="text-xs text-gray-400">{t('settings.resetAppDesc')}</p>
            </div>
          </button>
        </div>
      </div>

      {/* ── Destructive restore confirmation dialog ──────────────────────── */}
      <Dialog open={!!confirmRestore} onOpenChange={(open) => { if (!open) setConfirmRestore(null) }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('settings.restoreConfirmTitle')}</DialogTitle>
            <DialogDescription>{t('settings.restoreConfirmDesc')}</DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setConfirmRestore(null)} disabled={isBusy}>
              {t('common.cancel')}
            </Button>
            <Button
              variant="destructive"
              disabled={isBusy}
              onClick={async () => {
                if (confirmRestore) await confirmRestore()
                setConfirmRestore(null)
              }}
            >
              {isBusy ? t('common.loading') : t('settings.restoreConfirmAction')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Factory reset confirmation dialog ────────────────────────────── */}
      <Dialog open={confirmReset} onOpenChange={(open) => { if (!open && !isBusy) setConfirmReset(false) }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="text-red-600">{t('settings.resetConfirmTitle')}</DialogTitle>
            <DialogDescription>{t('settings.resetConfirmDesc')}</DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setConfirmReset(false)} disabled={isBusy}>
              {t('common.cancel')}
            </Button>
            <Button variant="destructive" disabled={isBusy} onClick={handleResetConfirm}>
              {isBusy ? t('common.loading') : t('settings.resetConfirmAction')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Post-reset setup dialog (required) ───────────────────────────── */}
      <Dialog open={postResetSetupOpen} onOpenChange={() => {}}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('settings.resetSetupTitle')}</DialogTitle>
            <DialogDescription>{t('settings.resetSetupDesc')}</DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-2">
              <p className="text-sm font-medium">1. {t('settings.sectionLanguage')}</p>
              <div className="rounded-xl border overflow-hidden">
                {(['en', 'es'] as const).map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => setPostResetLanguage(lang)}
                    className="flex w-full items-center justify-between px-3 py-2 text-sm hover:bg-gray-50"
                  >
                    <span>{lang === 'en' ? t('settings.languageEnglish') : t('settings.languageSpanish')}</span>
                    {postResetLanguage === lang ? <span className="h-2 w-2 rounded-full bg-indigo-500" /> : null}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-sm font-medium">2. {t('settings.baseCurrency')}</p>
              <Select value={postResetCurrency} onValueChange={(v) => setPostResetCurrency(v ?? 'USD')}>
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

          <DialogFooter className="gap-2">
            <Button onClick={handlePostResetSetupSave} disabled={isBusy}>
              {isBusy ? t('common.loading') : t('settings.resetSetupAction')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

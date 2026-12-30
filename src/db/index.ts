// Current DB version: 9
import Dexie, { type Table } from 'dexie'
import type {
  Account,
  AiAnalysis,
  Budget,
  Category,
  ExchangeRate,
  FuelLog,
  Label,
  RecurringTransaction,
  Setting,
  Transaction,
  Vehicle,
  VehicleService,
  CreditCardNotificationEvent,
} from '@/types'

class ExpenseTrackingDB extends Dexie {
  transactions!: Table<Transaction, string>
  accounts!: Table<Account, string>
  categories!: Table<Category, string>
  labels!: Table<Label, string>
  exchangeRates!: Table<ExchangeRate, string>
  settings!: Table<Setting, string>
  budgets!: Table<Budget, string>
  vehicles!: Table<Vehicle, string>
  fuelLogs!: Table<FuelLog, string>
  vehicleServices!: Table<VehicleService, string>
  recurringTransactions!: Table<RecurringTransaction, string>
  aiAnalyses!: Table<AiAnalysis, string>
  creditCardNotificationEvents!: Table<CreditCardNotificationEvent, string>

  constructor() {
    super('ExpenseTracking')
    this.version(1).stores({
      transactions: 'id, date, accountId, toAccountId, categoryId, type, status, transferId',
      accounts:     'id, type, currency',
      categories:   'id, isCustom',
      labels:       'id',
      exchangeRates:'id, fromCurrency, toCurrency, date',
      settings:     'key',
      budgets:      'id, categoryId, period',
      vehicles:     'id',
      fuelLogs:     'id, vehicleId, date',
      vehicleServices: 'id, vehicleId, date',
    })
    // Version 2: index archivedAt on vehicles for active/archived filtering
    this.version(2).stores({
      vehicles: 'id, archivedAt',
    })
    // Version 3: add type index on categories
    this.version(3).stores({
      categories: 'id, isCustom, type',
    }).upgrade(tx => {
      return tx.table('categories').toCollection().modify(cat => {
        if (!cat.type) cat.type = 'expense'
      })
    })
    // Version 4: add deletedAt index on categories for soft-delete
    this.version(4).stores({
      categories: 'id, isCustom, type, deletedAt',
    })
    // Version 5: add hidden index on accounts for app-wide exclusion
    this.version(5).stores({
      accounts: 'id, type, currency, hidden',
    }).upgrade((tx) => {
      return tx.table('accounts').toCollection().modify((account) => {
        if (account.hidden == null) account.hidden = false
      })
    })
    // Version 6: add subtype index on accounts
    this.version(6).stores({
      accounts: 'id, type, subtype, currency, hidden',
    }).upgrade((tx) => {
      return tx.table('accounts').toCollection().modify((account) => {
        if (account.subtype == null) account.subtype = ''
      })
    })
    // Version 7: add cancelled index on accounts
    this.version(7).stores({
      accounts: 'id, type, subtype, currency, hidden, cancelled',
    }).upgrade((tx) => {
      return tx.table('accounts').toCollection().modify((account) => {
        if (account.cancelled == null) account.cancelled = false
      })
    })
    // Version 8: add recurringTransactions table for scheduled/reminder transactions
    this.version(8).stores({
      recurringTransactions: 'id, nextDueDate, accountId, categoryId, active',
    })
    // Version 9: add aiAnalyses table for AI analysis history and caching
    this.version(9).stores({
      aiAnalyses: 'id, period, createdAt',
    })
    // Version 10: credit-card billing notification event deduplication
    this.version(10).stores({
      creditCardNotificationEvents: 'id, accountId, cycleKey, eventType, createdAt',
    })
  }
}

export const db = new ExpenseTrackingDB()

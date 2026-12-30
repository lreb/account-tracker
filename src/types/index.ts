// ─── Enums / union types ────────────────────────────────────────────────────

export type TransactionType = 'income' | 'expense' | 'transfer'
export type TransactionStatus = 'pending' | 'cleared' | 'reconciled' | 'cancelled'
export type AccountType = 'asset' | 'liability'
export type CategoryType = 'income' | 'expense' | 'any'
export type BudgetPeriod = 'weekly' | 'monthly' | 'yearly'
export type AppTheme = 'light' | 'dark' | 'system'
export type RecurringInterval = 'daily' | 'weekly' | 'biweekly' | 'monthly' | 'yearly'

// ─── Core domain types ───────────────────────────────────────────────────────

export interface Transaction {
  id: string
  type: TransactionType
  amount: number              // integer cents in account's currency
  date: string                // ISO 8601
  categoryId: string
  accountId: string           // source account
  toAccountId?: string        // destination account (transfers only)
  description: string
  notes?: string
  status: TransactionStatus
  labels?: string[]           // label ids
  currency: string            // ISO 4217
  exchangeRate?: number       // rate vs. baseCurrency at time of entry
  originalAmount?: number     // source-currency cents (cross-currency transfers)
  originalCurrency?: string   // source currency code (cross-currency transfers)
  transferId?: string         // links the two sides of a transfer
}

export interface Account {
  id: string
  name: string
  type: AccountType
  subtype?: string           // optional account subtype (e.g. checking, credit-card)
  openingBalance: number      // integer cents in account's currency
  currency: string            // ISO 4217
  hidden?: boolean            // excluded from app totals and account selectors
  cancelled?: boolean         // closed/cancelled account — excluded from all calculations
  creditLimit?: number        // credit-card limit in integer minor units
  statementClosingDay?: number // credit-card statement closing day, 1–31
  paymentDueDay?: number      // credit-card payment due day, 1–31
}

export type CreditCardNotificationEventType =
  | 'closing-soon'
  | 'closing-today'
  | 'due-soon'
  | 'due-today'
  | 'overdue'

export interface CreditCardNotificationEvent {
  id: string
  accountId: string
  cycleKey: string
  eventType: CreditCardNotificationEventType
  createdAt: string
}

export interface Category {
  id: string
  name: string
  icon: string                // lucide icon name
  isCustom: boolean
  type: CategoryType          // 'income' | 'expense' | 'any'
  deletedAt?: string          // ISO 8601 — set when soft-deleted, absent when active
}

export interface Label {
  id: string
  name: string
  color?: string              // hex color for badge UI
}

export interface ExchangeRate {
  id: string
  fromCurrency: string        // ISO 4217
  toCurrency: string          // ISO 4217
  rate: number                // up to 6 decimal places
  date: string                // ISO 8601
}

export interface Setting {
  key: string                 // e.g. 'baseCurrency', 'language', 'theme'
  value: string
}

export interface Budget {
  id: string
  categoryId: string
  amount: number              // limit in baseCurrency cents
  period: BudgetPeriod
  rollover: boolean
  startDate: string           // ISO 8601
  endDate?: string            // ISO 8601 — open-ended if omitted
  currency: string            // must match baseCurrency
}

export interface Vehicle {
  id: string
  name: string
  make?: string
  model?: string
  year?: number
  initialOdometer?: number   // odometer reading at registration (in vehicle's unit)
  odometerUnit?: 'km' | 'mi' // defaults to 'km' when absent
  archivedAt?: string        // ISO 8601 — set when archived, absent when active
}

export interface FuelLog {
  id: string
  vehicleId: string
  date: string                // ISO 8601
  liters: number
  totalCost: number           // integer cents
  odometer: number            // km reading at fill-up
  notes?: string
  transactionId?: string      // linked expense transaction
}

export interface VehicleService {
  id: string
  vehicleId: string
  date: string                // ISO 8601
  serviceType: string
  cost: number                // integer cents
  odometer: number
  notes?: string
  nextServiceKm?: number
  nextServiceDate?: string    // ISO 8601
  transactionId?: string      // linked expense transaction
}

// ─── Recurring Transactions (Reminders) ─────────────────────────────────────

export interface RecurringTransaction {
  id: string
  // ─── Transaction template ─────────────────────────────────────────────────
  type: TransactionType
  amount: number              // integer cents in account's currency
  categoryId: string
  accountId: string
  toAccountId?: string        // transfers only
  description: string
  notes?: string
  status: TransactionStatus   // status applied to generated transactions
  labels?: string[]           // label ids
  currency: string            // ISO 4217
  exchangeRate?: number
  // ─── Schedule ─────────────────────────────────────────────────────────────
  interval: RecurringInterval
  startDate: string           // ISO 8601 date of first occurrence
  time: string                // HH:mm — time of day for generated transactions
  totalOccurrences: number    // expected total payment count
  occurrencesFired: number    // how many have been applied so far
  nextDueDate: string         // ISO 8601 date — next scheduled occurrence
  // ─── Metadata ─────────────────────────────────────────────────────────────
  createdAt: string           // ISO 8601
  active: boolean             // false when paused or all occurrences completed
}

// ─── AI Analysis History ─────────────────────────────────────────────────────

export interface AiAnalysis {
  id: string
  period: string              // "YYYY-MM" — month analysed
  scopeDays: string | number  // 'current-month' | 'last-month' | 'last-3-months' | 'last-quarter' | 'last-6-months' | 'last-year' | 30 | 90 | 365
  prompt: string              // serialized FinancialSummary sent to AI
  response: string            // AI response text
  provider: string            // "openai-compatible" | "anthropic" | "ollama" | etc.
  model: string               // "gpt-4o-mini" | "claude-3-haiku" | etc.
  transactionCount: number    // how many transactions were in the analysis
  createdAt: string           // ISO 8601
}

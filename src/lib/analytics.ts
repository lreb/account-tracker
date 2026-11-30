import type { PostHog } from 'posthog-js'
import type { TransactionType } from '@/types'

/**
 * Anonymous, allowlisted product analytics (PostHog) — see ADR-010 and
 * docs/security.md.
 *
 * Privacy rules enforced by this module:
 * - Events may only carry coarse enums, counts and app metadata. Amounts,
 *   account names, notes, descriptions, ids and free-form user input are
 *   prohibited (enforced by the typed event map below).
 * - Users stay anonymous: no identify(), no emails, no person properties.
 * - Autocapture, pageview capture and session recording are disabled; only
 *   explicit trackEvent() calls can ever send data.
 * - The PostHog library is loaded lazily, and only when the user's
 *   `analyticsEnabled` setting is on (opt-out, Settings → Preferences) and a
 *   build-time VITE_POSTHOG_KEY exists. When disabled, no analytics code is
 *   ever downloaded or executed.
 */

export type RouteName =
  | 'dashboard'
  | 'transactions_list'
  | 'transaction_new'
  | 'transaction_edit'
  | 'balance_sheet'
  | 'balance_sheet_detail'
  | 'vehicles_list'
  | 'vehicle_detail'
  | 'fuel_log_new'
  | 'fuel_log_edit'
  | 'service_new'
  | 'service_edit'
  | 'reports'
  | 'budgets'
  | 'insights'
  | 'insights_recurring'
  | 'insights_category_alerts'
  | 'insights_savings'
  | 'insights_projection'
  | 'reminders_list'
  | 'reminder_new'
  | 'reminder_edit'
  | 'tools_compound_interest'
  | 'settings'
  | 'settings_accounts'
  | 'settings_account_new'
  | 'settings_account_edit'
  | 'settings_categories'
  | 'settings_labels'
  | 'settings_exchange_rates'
  | 'settings_import_export'
  | 'settings_google_drive'
  | 'settings_data_retention'
  | 'settings_preferences'
  | 'settings_ai'

export interface AnalyticsEventProperties {
  app_opened: { appVersion: string; locale: string; standalone: boolean }
  route_viewed: { route: RouteName }
  transaction_created: { kind: TransactionType }
  transaction_cancelled: { kind: TransactionType }
  budget_created: undefined
  vehicle_created: undefined
  fuel_log_created: undefined
  service_created: undefined
  reminder_created: undefined
  import_completed: { format: 'csv' | 'json'; count?: number }
  export_completed: { format: 'csv' | 'json' }
  sync_started: { direction: 'backup' | 'restore' }
  ai_analysis_requested: { provider: string; scope: string }
}

export type AnalyticsEventName = keyof AnalyticsEventProperties

type PostHogClient = Pick<PostHog, 'init' | 'opt_in_capturing' | 'opt_out_capturing' | 'capture'>

const DEFAULT_API_HOST = 'https://us.i.posthog.com'

let client: PostHogClient | null = null
let loading: Promise<void> | null = null
let initialized = false
let captureEnabled = false
let appOpenedTracked = false
const pendingEvents: { event: AnalyticsEventName; properties?: Record<string, unknown> }[] = []

function posthogKey(): string | undefined {
  return import.meta.env.VITE_POSTHOG_KEY || undefined
}

function loadClient(): Promise<void> {
  if (!loading) {
    loading = import('posthog-js')
      .then((mod) => {
        client = mod.default
      })
      .catch(() => {
        // Analytics must never break the app; fail silently and let the next
        // init attempt retry.
        loading = null
      })
  }
  return loading
}

/**
 * Idempotent. Loads the PostHog library (only when a project key is
 * configured) and drives the opt-in/opt-out state from the user's
 * `analyticsEnabled` setting. Events captured before the library finishes
 * loading are queued and flushed once it is ready.
 */
export function initAnalytics(enabled: boolean): void {
  const key = posthogKey()
  if (!key) {
    captureEnabled = false
    pendingEvents.length = 0
    return
  }
  captureEnabled = enabled
  if (!enabled) {
    pendingEvents.length = 0
    if (initialized) client?.opt_out_capturing()
    return
  }
  void loadClient().then(() => {
    if (!client || !captureEnabled) return
    if (!initialized) {
      client.init(key, {
        api_host: import.meta.env.VITE_POSTHOG_HOST || DEFAULT_API_HOST,
        // Privacy: disable every automatic capture mechanism so only the
        // explicitly allowlisted events above are ever sent.
        autocapture: false,
        capture_pageview: false,
        capture_pageleave: false,
        disable_session_recording: true,
        disable_surveys: true,
        opt_out_capturing_by_default: true,
        // Queue events locally while offline; flush when back online.
        persistence: 'localStorage+cookie',
      })
      initialized = true
    }
    client.opt_in_capturing()
    for (const { event, properties } of pendingEvents.splice(0)) {
      client.capture(event, properties)
    }
  })
}

export function trackEvent<K extends AnalyticsEventName>(
  event: K,
  ...args: AnalyticsEventProperties[K] extends undefined
    ? []
    : [properties: AnalyticsEventProperties[K]]
): void {
  if (!captureEnabled) return
  const properties = args[0] as Record<string, unknown> | undefined
  if (client) client.capture(event, properties)
  else pendingEvents.push({ event, properties })
}

/** Boot event. Guarded so React StrictMode's double effect doesn't double-count. */
export function trackAppOpened(locale: string): void {
  if (appOpenedTracked) return
  appOpenedTracked = true
  trackEvent('app_opened', {
    appVersion: __APP_VERSION__,
    locale,
    standalone: typeof window.matchMedia === 'function'
      && window.matchMedia('(display-mode: standalone)').matches,
  })
}

const ROUTE_PATTERNS: readonly (readonly [RegExp, RouteName])[] = [
  [/^\/$/, 'dashboard'],
  [/^\/transactions\/new$/, 'transaction_new'],
  [/^\/transactions\/[^/]+$/, 'transaction_edit'],
  [/^\/transactions$/, 'transactions_list'],
  [/^\/balance-sheet\/[^/]+$/, 'balance_sheet_detail'],
  [/^\/balance-sheet$/, 'balance_sheet'],
  [/^\/vehicles\/[^/]+\/fuel\/new$/, 'fuel_log_new'],
  [/^\/vehicles\/[^/]+\/fuel\/[^/]+$/, 'fuel_log_edit'],
  [/^\/vehicles\/[^/]+\/service\/new$/, 'service_new'],
  [/^\/vehicles\/[^/]+\/service\/[^/]+$/, 'service_edit'],
  [/^\/vehicles\/[^/]+$/, 'vehicle_detail'],
  [/^\/vehicles$/, 'vehicles_list'],
  [/^\/reports$/, 'reports'],
  [/^\/budgets$/, 'budgets'],
  [/^\/insights\/recurring$/, 'insights_recurring'],
  [/^\/insights\/category-alerts$/, 'insights_category_alerts'],
  [/^\/insights\/savings$/, 'insights_savings'],
  [/^\/insights\/projection$/, 'insights_projection'],
  [/^\/insights$/, 'insights'],
  [/^\/reminders\/new$/, 'reminder_new'],
  [/^\/reminders\/[^/]+$/, 'reminder_edit'],
  [/^\/reminders$/, 'reminders_list'],
  [/^\/tools\/compound-interest$/, 'tools_compound_interest'],
  [/^\/settings\/accounts\/new$/, 'settings_account_new'],
  [/^\/settings\/accounts\/[^/]+$/, 'settings_account_edit'],
  [/^\/settings\/accounts$/, 'settings_accounts'],
  [/^\/settings\/categories$/, 'settings_categories'],
  [/^\/settings\/labels$/, 'settings_labels'],
  [/^\/settings\/exchange-rates$/, 'settings_exchange_rates'],
  [/^\/settings\/import-export$/, 'settings_import_export'],
  [/^\/settings\/google-drive$/, 'settings_google_drive'],
  [/^\/settings\/data-retention$/, 'settings_data_retention'],
  [/^\/settings\/preferences$/, 'settings_preferences'],
  [/^\/settings\/ai-assistant$/, 'settings_ai'],
  [/^\/settings$/, 'settings'],
]

/**
 * Maps a router pathname to a stable, low-cardinality route name. Parameterized
 * segments (account ids, transaction ids) never reach the result. Returns null
 * for unmapped paths (e.g. /oauth-callback, which is deliberately not tracked
 * because it carries OAuth state).
 */
export function resolveRouteName(pathname: string): RouteName | null {
  for (const [pattern, route] of ROUTE_PATTERNS) {
    if (pattern.test(pathname)) return route
  }
  return null
}

/** Test-only: reset module state between tests. */
export function __resetAnalyticsForTesting(): void {
  client = null
  loading = null
  initialized = false
  captureEnabled = false
  appOpenedTracked = false
  pendingEvents.length = 0
}

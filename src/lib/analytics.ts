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
 * - PostHog's default autocapture, pageview capture and session recording
 *   remain enabled alongside the explicitly allowlisted product events.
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
  account_created: undefined
  category_created: undefined
  label_created: undefined
  exchange_rates_updated: { source: 'api' | 'manual' }
  pwa_install_prompt_completed: { outcome: 'accepted' | 'dismissed' }
}

export type AnalyticsEventName = keyof AnalyticsEventProperties

type PostHogClient = Pick<PostHog, 'init' | 'opt_in_capturing' | 'opt_out_capturing' | 'capture' | 'logger'>

type AppLog = { message: string; attributes?: Record<string, string> }

let client: PostHogClient | null = null
let loading: Promise<void> | null = null
let initialized = false
let captureEnabled = false
let appOpenedTracked = false
let aiSessionId: string | null = null
const pendingEvents: { event: string; properties?: Record<string, unknown> }[] = []
const pendingLogs: AppLog[] = []
const emittedLifecycleLogs = new Set<string>()

// Financial prompts and completions can contain user-entered data, so keep
// AI Observability content capture disabled while retaining trace metadata.
const AI_OBSERVABILITY_PRIVACY_MODE = true

function posthogConfig(): { key: string; host: string } | undefined {
  const key = import.meta.env.VITE_POSTHOG_KEY
  const host = import.meta.env.VITE_POSTHOG_HOST

  if (key && host) return { key, host }

  if (import.meta.env.DEV) {
    const missingVariable = key ? 'VITE_POSTHOG_HOST' : 'VITE_POSTHOG_KEY'
    throw new Error(`${missingVariable} variable required by PostHog is missing or un-configured, this causes events to be silently missed. This error stops appearing once ${missingVariable} is configured`)
  }

  return undefined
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
  const config = posthogConfig()
  if (!config) {
    captureEnabled = false
    pendingEvents.length = 0
    pendingLogs.length = 0
    return
  }
  captureEnabled = enabled
  if (!enabled) {
    pendingEvents.length = 0
    pendingLogs.length = 0
    if (initialized) client?.opt_out_capturing()
    return
  }
  void loadClient().then(() => {
    if (!client || !captureEnabled) return
    if (!initialized) {
      client.init(config.key, {
        api_host: config.host,
        defaults: '2026-08-30',
        capture_exceptions: {
          capture_unhandled_errors: true,
          capture_unhandled_rejections: true,
          capture_console_errors: false,
        },
        logs: {
          serviceName: 'expense-tracking-web',
          environment: import.meta.env.MODE,
          serviceVersion: __APP_VERSION__,
        },
      })
      initialized = true
    }
    client.opt_in_capturing()
    for (const { event, properties } of pendingEvents.splice(0)) {
      sendCapture(event, properties)
    }
    for (const { message, attributes } of pendingLogs.splice(0)) {
      sendAppLog(message, attributes)
    }
  })
}

function sendCapture(event: string, properties?: Record<string, unknown>): void {
  try {
    client?.capture(event, properties)
  } catch {
    // PostHog capture must never interrupt the app's primary work.
  }
}

export function trackEvent<K extends AnalyticsEventName>(
  event: K,
  ...args: AnalyticsEventProperties[K] extends undefined
    ? []
    : [properties: AnalyticsEventProperties[K]]
): void {
  if (!captureEnabled) return
  const properties = args[0] as Record<string, unknown> | undefined
  if (client) sendCapture(event, properties)
  else pendingEvents.push({ event, properties })
}

/**
 * Dedicated PostHog lifecycle logger. Existing console and application loggers
 * are intentionally not forwarded, so every exported log line is declared here.
 */
function sendAppLog(message: string, attributes?: Record<string, string>): void {
  try {
    client?.logger.info(message, attributes)
  } catch {
    // Log delivery must never interrupt the app's primary work.
  }
}

export function logAppLifecycle(message: string, attributes?: Record<string, string>): void {
  if (!captureEnabled) return
  const logKey = `${message}:${JSON.stringify(attributes)}`
  if (emittedLifecycleLogs.has(logKey)) return
  emittedLifecycleLogs.add(logKey)
  if (client) sendAppLog(message, attributes)
  else pendingLogs.push({ message, attributes })
}

export interface AiGenerationContext {
  traceId: string
  spanId: string
  sessionId: string
  startedAt: number
}

export interface AiGenerationCapture {
  context: AiGenerationContext
  model: string
  provider: string
  input: ReadonlyArray<{ role: string; content: string }>
  output?: string
  stream: boolean
  firstTokenAt?: number
}

function createAiObservabilityId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `ai-${Date.now()}-${Math.random().toString(36).slice(2)}`
}

/**
 * Starts one AI Observability trace for an LLM turn. This browser-only app has
 * no conversation or user identity, so its current page process is the AI
 * session and PostHog's anonymous distinct id remains in use.
 */
export function startAiGeneration(): AiGenerationContext {
  aiSessionId ??= createAiObservabilityId()
  return {
    traceId: createAiObservabilityId(),
    spanId: createAiObservabilityId(),
    sessionId: aiSessionId,
    startedAt: Date.now(),
  }
}

/** Captures a completed custom-provider LLM call without blocking the caller. */
export function captureAiGeneration({
  context,
  model,
  provider,
  input,
  output,
  stream,
  firstTokenAt,
}: AiGenerationCapture): void {
  if (!captureEnabled) return

  const properties: Record<string, unknown> = {
    $ai_trace_id: context.traceId,
    $ai_session_id: context.sessionId,
    $ai_span_id: context.spanId,
    $ai_span_name: 'chat_completion',
    $ai_model: model,
    $ai_provider: provider,
    $ai_latency: (Date.now() - context.startedAt) / 1000,
    $ai_stream: stream,
  }

  if (stream && firstTokenAt !== undefined) {
    properties.$ai_time_to_first_token = (firstTokenAt - context.startedAt) / 1000
  }

  if (!AI_OBSERVABILITY_PRIVACY_MODE) {
    properties.$ai_input = input
    if (output !== undefined) {
      properties.$ai_output_choices = [{ role: 'assistant', content: output }]
    }
  }

  if (client) sendCapture('$ai_generation', properties)
  else pendingEvents.push({ event: '$ai_generation', properties })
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
  aiSessionId = null
  pendingEvents.length = 0
  pendingLogs.length = 0
  emittedLifecycleLogs.clear()
}

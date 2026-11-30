import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('posthog-js', () => ({
  default: {
    init: vi.fn(),
    opt_in_capturing: vi.fn(),
    opt_out_capturing: vi.fn(),
    capture: vi.fn(),
  },
}))

import posthog from 'posthog-js'
import {
  __resetAnalyticsForTesting,
  initAnalytics,
  resolveRouteName,
  trackAppOpened,
  trackEvent,
} from './analytics'

const posthogMock = vi.mocked(posthog, true)

describe('analytics', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.unstubAllEnvs()
    __resetAnalyticsForTesting()
  })

  describe('initAnalytics', () => {
    it('does not load or initialize PostHog when no project key is configured', async () => {
      initAnalytics(true)
      await Promise.resolve()
      expect(posthogMock.init).not.toHaveBeenCalled()
      expect(posthogMock.opt_in_capturing).not.toHaveBeenCalled()
      expect(posthogMock.capture).not.toHaveBeenCalled()
    })

    it('loads PostHog with privacy-first options when enabled and a key exists', async () => {
      vi.stubEnv('VITE_POSTHOG_KEY', 'phc_test_key')
      initAnalytics(true)
      await vi.waitFor(() => expect(posthogMock.init).toHaveBeenCalledOnce())
      expect(posthogMock.init).toHaveBeenCalledWith('phc_test_key', expect.objectContaining({
        autocapture: false,
        capture_pageview: false,
        disable_session_recording: true,
        disable_surveys: true,
        opt_out_capturing_by_default: true,
      }))
      expect(posthogMock.opt_in_capturing).toHaveBeenCalledOnce()
    })

    it('does not load the library when disabled', async () => {
      vi.stubEnv('VITE_POSTHOG_KEY', 'phc_test_key')
      initAnalytics(false)
      await Promise.resolve()
      expect(posthogMock.init).not.toHaveBeenCalled()
      expect(posthogMock.opt_out_capturing).not.toHaveBeenCalled()
    })

    it('only initializes once across repeated calls', async () => {
      vi.stubEnv('VITE_POSTHOG_KEY', 'phc_test_key')
      initAnalytics(true)
      await vi.waitFor(() => expect(posthogMock.init).toHaveBeenCalledOnce())
      initAnalytics(true)
      await vi.waitFor(() => expect(posthogMock.opt_in_capturing).toHaveBeenCalledTimes(2))
      expect(posthogMock.init).toHaveBeenCalledOnce()
    })

    it('opts out of capturing when disabled after being enabled', async () => {
      vi.stubEnv('VITE_POSTHOG_KEY', 'phc_test_key')
      initAnalytics(true)
      await vi.waitFor(() => expect(posthogMock.init).toHaveBeenCalledOnce())
      initAnalytics(false)
      expect(posthogMock.opt_out_capturing).toHaveBeenCalledOnce()
      trackEvent('budget_created')
      expect(posthogMock.capture).not.toHaveBeenCalled()
    })
  })

  describe('trackEvent', () => {
    it('does not capture when analytics were never enabled', () => {
      vi.stubEnv('VITE_POSTHOG_KEY', 'phc_test_key')
      trackEvent('transaction_created', { kind: 'expense' })
      expect(posthogMock.capture).not.toHaveBeenCalled()
    })

    it('does not capture when no project key is configured even if enabled', async () => {
      initAnalytics(true)
      await Promise.resolve()
      trackEvent('budget_created')
      expect(posthogMock.capture).not.toHaveBeenCalled()
    })

    it('captures allowlisted events with their properties when enabled', async () => {
      vi.stubEnv('VITE_POSTHOG_KEY', 'phc_test_key')
      initAnalytics(true)
      await vi.waitFor(() => expect(posthogMock.init).toHaveBeenCalledOnce())
      trackEvent('transaction_created', { kind: 'expense' })
      trackEvent('budget_created')
      trackEvent('export_completed', { format: 'csv' })
      expect(posthogMock.capture).toHaveBeenNthCalledWith(1, 'transaction_created', { kind: 'expense' })
      expect(posthogMock.capture).toHaveBeenNthCalledWith(2, 'budget_created', undefined)
      expect(posthogMock.capture).toHaveBeenNthCalledWith(3, 'export_completed', { format: 'csv' })
    })

    it('queues events captured before the library finishes loading', async () => {
      vi.stubEnv('VITE_POSTHOG_KEY', 'phc_test_key')
      initAnalytics(true)
      trackEvent('route_viewed', { route: 'dashboard' })
      expect(posthogMock.capture).not.toHaveBeenCalled()
      await vi.waitFor(() => expect(posthogMock.capture).toHaveBeenCalledOnce())
      expect(posthogMock.capture).toHaveBeenCalledWith('route_viewed', { route: 'dashboard' })
    })

    it('drops queued events when analytics are disabled before the library loads', async () => {
      vi.stubEnv('VITE_POSTHOG_KEY', 'phc_test_key')
      initAnalytics(true)
      trackEvent('route_viewed', { route: 'dashboard' })
      initAnalytics(false)
      await Promise.resolve()
      expect(posthogMock.capture).not.toHaveBeenCalled()
    })
  })

  describe('trackAppOpened', () => {
    it('captures the boot event once', async () => {
      vi.stubEnv('VITE_POSTHOG_KEY', 'phc_test_key')
      initAnalytics(true)
      trackAppOpened('es')
      trackAppOpened('es')
      await vi.waitFor(() => expect(posthogMock.capture).toHaveBeenCalledOnce())
      expect(posthogMock.capture).toHaveBeenCalledWith('app_opened', expect.objectContaining({
        locale: 'es',
        standalone: false,
      }))
    })
  })

  describe('resolveRouteName', () => {
    it.each<[string, string]>([
      ['/', 'dashboard'],
      ['/transactions', 'transactions_list'],
      ['/transactions/new', 'transaction_new'],
      ['/transactions/some-uuid', 'transaction_edit'],
      ['/balance-sheet', 'balance_sheet'],
      ['/balance-sheet/acc-1', 'balance_sheet_detail'],
      ['/vehicles/veh-1/fuel/new', 'fuel_log_new'],
      ['/vehicles/veh-1/fuel/log-1', 'fuel_log_edit'],
      ['/vehicles/veh-1', 'vehicle_detail'],
      ['/insights/recurring', 'insights_recurring'],
      ['/insights', 'insights'],
      ['/reminders/new', 'reminder_new'],
      ['/settings/accounts/acc-1', 'settings_account_edit'],
      ['/settings/preferences', 'settings_preferences'],
      ['/settings', 'settings'],
    ])('maps %s to %s', (pathname, expected) => {
      expect(resolveRouteName(pathname)).toBe(expected)
    })

    it('returns null for unmapped routes such as the OAuth callback', () => {
      expect(resolveRouteName('/oauth-callback')).toBeNull()
      expect(resolveRouteName('/unknown/path')).toBeNull()
    })
  })
})

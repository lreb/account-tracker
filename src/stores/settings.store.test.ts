import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/db'
import { useSettingsStore } from './settings.store'

vi.mock('sonner', () => ({
  toast: {
    error: vi.fn(),
    success: vi.fn(),
  },
}))

describe('useSettingsStore — analyticsEnabled', () => {
  beforeEach(async () => {
    await db.settings.clear()
    useSettingsStore.setState({ analyticsEnabled: true })
    vi.clearAllMocks()
  })

  it('defaults to enabled when no value is stored', async () => {
    const { load } = useSettingsStore.getState()
    await load()
    expect(useSettingsStore.getState().analyticsEnabled).toBe(true)
  })

  it('persists an opt-out to Dexie and updates in-memory state', async () => {
    const { saveSetting } = useSettingsStore.getState()
    await saveSetting('analyticsEnabled', '0')

    expect(useSettingsStore.getState().analyticsEnabled).toBe(false)
    const row = await db.settings.get('analyticsEnabled')
    expect(row?.value).toBe('0')
  })

  it('persists an opt-in and updates in-memory state', async () => {
    await db.settings.put({ key: 'analyticsEnabled', value: '0' })
    useSettingsStore.setState({ analyticsEnabled: false })

    const { saveSetting } = useSettingsStore.getState()
    await saveSetting('analyticsEnabled', '1')

    expect(useSettingsStore.getState().analyticsEnabled).toBe(true)
    const row = await db.settings.get('analyticsEnabled')
    expect(row?.value).toBe('1')
  })

  it('reflects a stored opt-out on load', async () => {
    await db.settings.put({ key: 'analyticsEnabled', value: '0' })

    const { load } = useSettingsStore.getState()
    await load()

    expect(useSettingsStore.getState().analyticsEnabled).toBe(false)
  })
})

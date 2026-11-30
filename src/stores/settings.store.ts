import { create } from 'zustand'
import { toast } from 'sonner'
import { db } from '@/db'
import { AI_PROVIDER_OPTIONS } from '@/lib/ai-provider'
import type { AiProviderType } from '@/lib/ai-provider'
import type { AppTheme } from '@/types'

function isValidProvider(v: string): v is AiProviderType {
  return AI_PROVIDER_OPTIONS.some((o) => o.value === v)
}

interface SettingsState {
  baseCurrency: string
  language: string
  theme: AppTheme
  googleClientId: string
  googleDriveFolderId: string
  googleDriveFolderName: string
  aiProvider: AiProviderType | ''
  aiApiKey: string
  aiBaseUrl: string
  aiModel: string
  /** Opt-out anonymous analytics toggle (ADR-010). Defaults to true. */
  analyticsEnabled: boolean
  load: () => Promise<void>
  saveSetting: (key: string, value: string) => Promise<void>
}

export const useSettingsStore = create<SettingsState>((set) => ({
  baseCurrency: 'USD',
  language: 'en',
  theme: 'system',
  googleClientId: '',
  googleDriveFolderId: 'root',
  googleDriveFolderName: '',
  aiProvider: '',
  aiApiKey: '',
  aiBaseUrl: 'https://api.openai.com/v1',
  aiModel: 'gpt-4o-mini',
  analyticsEnabled: true,

  load: async () => {
    try {
      const rows = await db.settings.toArray()
      const map = Object.fromEntries(rows.map((r) => [r.key, r.value]))
      set({
        baseCurrency: map['baseCurrency'] ?? 'USD',
        language: map['language'] ?? 'en',
        theme: (map['theme'] as AppTheme) ?? 'system',
        googleClientId: map['googleClientId'] ?? '',
        googleDriveFolderId: map['googleDriveFolderId'] ?? 'root',
        googleDriveFolderName: map['googleDriveFolderName'] ?? '',
        aiProvider: isValidProvider(map['aiProvider'] ?? '') ? map['aiProvider'] as AiProviderType : '',
        aiApiKey: map['aiApiKey'] ?? '',
        aiBaseUrl: map['aiBaseUrl'] ?? 'https://api.openai.com/v1',
        aiModel: map['aiModel'] ?? 'gpt-4o-mini',
        analyticsEnabled: map['analyticsEnabled'] !== '0',
      })
    } catch (err) {
      console.error(err)
      toast.error('Failed to load settings')
    }
  },

  saveSetting: async (key, value) => {
    try {
      await db.settings.put({ key, value })
      if (key === 'baseCurrency') set({ baseCurrency: value })
      else if (key === 'language') set({ language: value })
      else if (key === 'theme') set({ theme: value as AppTheme })
      else if (key === 'googleClientId') set({ googleClientId: value })
      else if (key === 'googleDriveFolderId') set({ googleDriveFolderId: value })
      else if (key === 'googleDriveFolderName') set({ googleDriveFolderName: value })
      else if (key === 'aiProvider') set({ aiProvider: isValidProvider(value) ? value : '' })
      else if (key === 'aiApiKey') set({ aiApiKey: value })
      else if (key === 'aiBaseUrl') set({ aiBaseUrl: value })
      else if (key === 'aiModel') set({ aiModel: value })
      else if (key === 'analyticsEnabled') set({ analyticsEnabled: value === '1' })
    } catch (err) {
      console.error(err)
      toast.error('Failed to save setting')
    }
  },
}))

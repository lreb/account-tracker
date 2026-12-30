import { create } from 'zustand'
import { db } from '@/db'
import type { CreditCardNotificationEvent } from '@/types'

interface CreditCardNotificationsState {
  events: CreditCardNotificationEvent[]
  load: () => Promise<void>
  record: (event: CreditCardNotificationEvent) => Promise<void>
}

export const useCreditCardNotificationsStore = create<CreditCardNotificationsState>((set) => ({
  events: [],

  load: async () => {
    const events = await db.creditCardNotificationEvents.orderBy('createdAt').reverse().toArray()
    set({ events })
  },

  record: async (event) => {
    const exists = await db.creditCardNotificationEvents.get(event.id)
    if (exists) return
    await db.creditCardNotificationEvents.add(event)
    set((state) => ({ events: [event, ...state.events] }))
  },
}))

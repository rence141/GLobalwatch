import { create } from 'zustand'
import type { ProviderId } from '../data/providers'

export interface ProviderConnection {
  state: 'loading' | 'ready' | 'cached' | 'error'
  retrievedAt: number | null
  message?: string
  generatedAt?: number | null
}
interface ProviderState {
  connections: Partial<Record<ProviderId, ProviderConnection>>
  update: (id: ProviderId, value: ProviderConnection) => void
  remove: (id: ProviderId) => void
}
export const useProviderStore = create<ProviderState>((set) => ({
  connections: {},
  remove: (id) =>
    set((state) => {
      const connections = { ...state.connections }
      delete connections[id]
      return { connections }
    }),
  update: (id, value) =>
    set((state) => ({ connections: { ...state.connections, [id]: value } })),
}))

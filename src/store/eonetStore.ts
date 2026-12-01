import { create } from 'zustand'
import {
  parseEonetFeed,
  EONET_URL,
  type EonetCalamityType,
  type EonetSnapshot,
} from '../data/eonet'
import { useProviderStore } from './providerStore'

export { type EonetCalamityType }
export const eonetTypes: EonetCalamityType[] = [
  'wildfire',
  'volcano',
  'flood',
  'landslide',
  'severe_storm',
]

export const eonetTypeNames: Record<EonetCalamityType, string> = {
  wildfire: 'Wildfires',
  volcano: 'Volcanoes',
  flood: 'Floods',
  landslide: 'Landslides',
  severe_storm: 'Severe storms',
}

interface EonetState {
  enabled: boolean
  state: 'idle' | 'loading' | 'ready' | 'error'
  snapshot: EonetSnapshot | null
  retrievedAt: number | null
  error: string
  visible: Record<EonetCalamityType, boolean>
  connect: () => void
  disconnect: () => void
  toggle: (type: EonetCalamityType) => void
  refresh: () => Promise<void>
}

let controller: AbortController | null = null
let sequence = 0
const ENABLED_KEY = 'globalwatch.monitoring.eonet'

function enabledByDefault() {
  try {
    return localStorage.getItem(ENABLED_KEY) === 'true'
  } catch {
    return false
  }
}

export const useEonetStore = create<EonetState>((set, get) => ({
  enabled: enabledByDefault(),
  state: 'idle',
  snapshot: null,
  retrievedAt: null,
  error: '',
  visible: {
    wildfire: true,
    volcano: true,
    flood: true,
    landslide: true,
    severe_storm: true,
  },
  connect: () => {
    set({ enabled: true })
    try {
      localStorage.setItem(ENABLED_KEY, 'true')
    } catch {
      /* Session preference is still usable. */
    }
  },
  disconnect: () => {
    sequence++
    controller?.abort()
    controller = null
    set({ enabled: false, state: 'idle', error: '' })
    try {
      localStorage.setItem(ENABLED_KEY, 'false')
    } catch {
      /* Session preference is still usable. */
    }
    useProviderStore.getState().remove('eonet')
  },
  toggle: (type) =>
    set((state) => ({
      visible: { ...state.visible, [type]: !state.visible[type] },
    })),
  refresh: async () => {
    if (!get().enabled || get().state === 'loading') return
    const current = ++sequence
    const requestController = new AbortController()
    controller = requestController
    const timeout = setTimeout(() => requestController.abort(), 15_000)
    set({ state: 'loading', error: '' })
    useProviderStore.getState().update('eonet', {
      state: 'loading',
      retrievedAt: get().retrievedAt,
    })
    try {
      const response = await fetch(EONET_URL, {
        signal: requestController.signal,
      })
      if (!response.ok)
        throw new Error(`EONET request failed (${response.status})`)
      const snapshot = parseEonetFeed(await response.json())
      if (current !== sequence || !get().enabled) return
      const retrievedAt = Date.now()
      set({ state: 'ready', snapshot, retrievedAt, error: '' })
      useProviderStore.getState().update('eonet', {
        state: 'ready',
        retrievedAt,
        message:
          'NASA EONET curated natural events; not an official warning feed or real-time sensor network.',
      })
    } catch (error) {
      if (current !== sequence || !get().enabled) return
      const message =
        error instanceof Error && error.name !== 'AbortError'
          ? error.message
          : 'EONET request timed out'
      set({ state: 'error', error: message })
      useProviderStore.getState().update('eonet', {
        state: 'error',
        retrievedAt: get().retrievedAt,
        message: get().snapshot
          ? 'Refresh failed; previous snapshot retained, not current coverage.'
          : message,
      })
    } finally {
      clearTimeout(timeout)
      if (current === sequence) controller = null
    }
  },
}))

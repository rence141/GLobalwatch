import { create } from 'zustand'
import { searchGfmScenes, type GfmScene } from '../data/gfm'
import { useProviderStore } from './providerStore'
import type { Bounds } from '../data/area'

interface GfmState {
  enabled: boolean
  state: 'idle' | 'loading' | 'ready' | 'error'
  scenes: GfmScene[]
  areaName: string
  retrievedAt: number | null
  error: string
  connect: () => void
  disconnect: () => void
  refresh: (bounds: Bounds, areaName: string) => Promise<void>
}

const ENABLED_KEY = 'globalwatch.monitoring.gfm'
let sequence = 0
let inFlight = false

function enabledByDefault() {
  try {
    return localStorage.getItem(ENABLED_KEY) === 'true'
  } catch {
    return false
  }
}

export const useGfmStore = create<GfmState>((set, get) => ({
  enabled: enabledByDefault(),
  state: 'idle',
  scenes: [],
  areaName: '',
  retrievedAt: null,
  error: '',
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
    set({ enabled: false, state: 'idle', error: '', scenes: [] })
    try {
      localStorage.setItem(ENABLED_KEY, 'false')
    } catch {
      /* Session preference is still usable. */
    }
    useProviderStore.getState().remove('gfm')
  },
  refresh: async (bounds, areaName) => {
    if (!get().enabled || inFlight) return
    inFlight = true
    const current = ++sequence
    set({ state: 'loading', error: '' })
    useProviderStore.getState().update('gfm', {
      state: 'loading',
      retrievedAt: get().retrievedAt,
    })
    try {
      const scenes = await searchGfmScenes({
        west: bounds.west,
        south: bounds.south,
        east: bounds.east,
        north: bounds.north,
      })
      if (current !== sequence || !get().enabled) return
      const retrievedAt = Date.now()
      set({ state: 'ready', scenes, areaName, retrievedAt, error: '' })
      useProviderStore.getState().update('gfm', {
        state: 'ready',
        retrievedAt,
      })
    } catch (error) {
      if (current !== sequence || !get().enabled) return
      const message =
        error instanceof Error ? error.message : 'GFM request failed'
      set({ state: 'error', error: message })
      useProviderStore.getState().update('gfm', {
        state: 'error',
        retrievedAt: get().retrievedAt,
        message: get().scenes.length
          ? 'Refresh failed; retained scenes may be outdated.'
          : message,
      })
    } finally {
      inFlight = false
    }
  },
}))

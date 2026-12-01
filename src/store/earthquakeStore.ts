import { create } from 'zustand'
import {
  parseEarthquakeFeed,
  type EarthquakeSnapshot,
} from '../data/earthquakes'
import { useProviderStore } from './providerStore'

export type EarthquakeFeedRange = 'day' | 'month'
const RANGE_KEY = 'globalwatch.monitoring.earthquakes.range'
// FDSN event catalog (USGS NEIC) — the official successor to the retired
// IRIS event service that powers the IRIS Earthquake Browser.
function feedUrl(range: EarthquakeFeedRange): string {
  const days = range === 'month' ? 30 : 1
  const start = new Date(Date.now() - days * 86_400_000).toISOString()
  return `https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&minmagnitude=2.5&starttime=${start}&orderby=time&limit=20000`
}
function rangeByDefault(): EarthquakeFeedRange {
  try {
    return localStorage.getItem(RANGE_KEY) === 'day' ? 'day' : 'month'
  } catch {
    return 'day'
  }
}
interface EarthquakeState {
  enabled: boolean
  feedRange: EarthquakeFeedRange
  state: 'idle' | 'loading' | 'ready' | 'error'
  snapshot: EarthquakeSnapshot | null
  retrievedAt: number | null
  error: string
  connect: () => void
  disconnect: () => void
  setFeedRange: (range: EarthquakeFeedRange) => void
  refresh: () => Promise<void>
}
let controller: AbortController | null = null
let sequence = 0
const ENABLED_KEY = 'globalwatch.monitoring.earthquakes'
function enabledByDefault() {
  try {
    return localStorage.getItem(ENABLED_KEY) === 'true'
  } catch {
    return false
  }
}
export const useEarthquakeStore = create<EarthquakeState>((set, get) => ({
  enabled: enabledByDefault(),
  feedRange: rangeByDefault(),
  state: 'idle',
  snapshot: null,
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
    controller?.abort()
    controller = null
    set({ enabled: false, state: 'idle', error: '' })
    try {
      localStorage.setItem(ENABLED_KEY, 'false')
    } catch {
      /* Session preference is still usable. */
    }
    useProviderStore.getState().remove('earthquakes')
  },
  setFeedRange: (feedRange) => {
    if (get().feedRange === feedRange) return
    set({ feedRange })
    try {
      localStorage.setItem(RANGE_KEY, feedRange)
    } catch {
      /* Session preference is still usable. */
    }
    void get().refresh()
  },
  refresh: async () => {
    if (!get().enabled || get().state === 'loading') return
    const current = ++sequence
    const requestController = new AbortController()
    controller = requestController
    const timeout = setTimeout(() => requestController.abort(), 10_000)
    set({ state: 'loading', error: '' })
    useProviderStore.getState().update('earthquakes', {
      state: 'loading',
      retrievedAt: get().retrievedAt,
      generatedAt: get().snapshot?.generatedAt ?? null,
    })
    try {
      const response = await fetch(feedUrl(get().feedRange), {
        signal: requestController.signal,
      })
      if (!response.ok)
        throw new Error(`USGS request failed (${response.status})`)
      const snapshot = parseEarthquakeFeed(await response.json())
      if (current !== sequence || !get().enabled) return
      const retrievedAt = Date.now()
      set({ state: 'ready', snapshot, retrievedAt, error: '' })
      useProviderStore.getState().update('earthquakes', {
        state: 'ready',
        retrievedAt,
        generatedAt: snapshot.generatedAt,
      })
    } catch (error) {
      if (current !== sequence || !get().enabled) return
      const message =
        error instanceof Error && error.name !== 'AbortError'
          ? error.message
          : 'USGS request timed out'
      set({ state: 'error', error: message })
      useProviderStore.getState().update('earthquakes', {
        state: 'error',
        retrievedAt: get().retrievedAt,
        generatedAt: get().snapshot?.generatedAt ?? null,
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

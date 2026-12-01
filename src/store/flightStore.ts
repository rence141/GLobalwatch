import { create } from 'zustand'
import { parseFlightResponse, type FlightSnapshot } from '../data/flights'
import { useProviderStore } from './providerStore'

export interface FlightQuery {
  latitude: number
  longitude: number
  radiusNm: number
}

interface FlightState {
  enabled: boolean
  state: 'idle' | 'loading' | 'ready' | 'error'
  snapshot: FlightSnapshot | null
  retrievedAt: number | null
  error: string
  lastQuery: FlightQuery
  connect: () => void
  disconnect: () => void
  refresh: (query?: FlightQuery) => Promise<void>
}

const ENABLED_KEY = 'globalwatch.monitoring.flights'
const DEFAULT_QUERY: FlightQuery = {
  latitude: 14.6,
  longitude: 121.0,
  radiusNm: 250,
}
let controller: AbortController | null = null
let sequence = 0

function enabledByDefault() {
  try {
    return localStorage.getItem(ENABLED_KEY) === 'true'
  } catch {
    return false
  }
}

export const useFlightStore = create<FlightState>((set, get) => ({
  enabled: enabledByDefault(),
  state: 'idle',
  snapshot: null,
  retrievedAt: null,
  error: '',
  lastQuery: DEFAULT_QUERY,
  connect: () => {
    set({ enabled: true })
    try {
      localStorage.setItem(ENABLED_KEY, 'true')
    } catch {
      /* Session preference is still usable. */
    }
    void get().refresh()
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
    useProviderStore.getState().remove('flights')
  },
  refresh: async (query) => {
    if (!get().enabled || get().state === 'loading') return
    const center = query ?? get().lastQuery
    set({ lastQuery: center })
    const current = ++sequence
    const requestController = new AbortController()
    controller = requestController
    const timeout = setTimeout(() => requestController.abort(), 15_000)
    set({ state: 'loading', error: '' })
    useProviderStore.getState().update('flights', {
      state: 'loading',
      retrievedAt: get().retrievedAt,
    })
    try {
      const url = `/api/flights/lat/${center.latitude.toFixed(4)}/lon/${center.longitude.toFixed(4)}/dist/${Math.round(center.radiusNm)}`
      const response = await fetch(url, { signal: requestController.signal })
      if (!response.ok)
        throw new Error(`ADS-B request failed (${response.status})`)
      const snapshot = parseFlightResponse(
        await response.json(),
        Date.now(),
        center.latitude,
        center.longitude,
        center.radiusNm,
      )
      if (current !== sequence || !get().enabled) return
      set({ state: 'ready', snapshot, retrievedAt: snapshot.retrievedAt, error: '' })
      useProviderStore.getState().update('flights', {
        state: 'ready',
        retrievedAt: snapshot.retrievedAt,
      })
    } catch (error) {
      if (current !== sequence || !get().enabled) return
      const message =
        error instanceof Error && error.name !== 'AbortError'
          ? error.message
          : 'ADS-B request timed out'
      set({ state: 'error', error: message })
      useProviderStore.getState().update('flights', {
        state: 'error',
        retrievedAt: get().retrievedAt,
        message: get().snapshot
          ? 'Refresh failed; previous positions retained, not current.'
          : message,
      })
    } finally {
      clearTimeout(timeout)
      if (current === sequence) controller = null
    }
  },
}))

import { create } from 'zustand'
import * as C from 'cesium'
import {
  fetchForecast,
  type WeatherForecast,
} from '../data/forecast'
import { getViewer } from '../cesium/viewer'
import { useDashboardStore } from './dashboardStore'

interface ForecastState {
  status: 'idle' | 'loading' | 'ready' | 'error'
  forecast: WeatherForecast | null
  retrievedAt: number | null
  error: string
  /** Weather for a clicked map place (city/airport/seaport), separate from
   *  the camera-center panel forecast. */
  placeForecast: WeatherForecast | null
  placeStatus: 'idle' | 'loading' | 'ready' | 'error'
  placeError: string
  placeKey: string | null
  refresh: () => Promise<void>
  loadPlace: (latitude: number, longitude: number) => Promise<void>
}

let inFlight = false
let placeInFlight = false
let placePending: { latitude: number; longitude: number; key: string } | null =
  null
const FORECAST_CACHE_TTL = 10 * 60_000 // 10 minutes
const forecastCache = new Map<string, { forecast: WeatherForecast; retrievedAt: number }>()

function target(): { latitude: number; longitude: number } {
  // Prefer the camera center — the forecast follows what the user is viewing.
  const viewer = getViewer()
  if (viewer && !viewer.isDestroyed()) {
    const carto = viewer.camera.positionCartographic
    if (carto && Number.isFinite(carto.latitude)) {
      return {
        latitude: C.Math.toDegrees(carto.latitude),
        longitude: C.Math.toDegrees(carto.longitude),
      }
    }
  }
  const area = useDashboardStore.getState().area
  return {
    latitude: (area.bounds.south + area.bounds.north) / 2,
    longitude: (area.bounds.west + area.bounds.east) / 2,
  }
}

function getCachedForecast(latitude: number, longitude: number): WeatherForecast | null {
  const key = `${latitude.toFixed(4)},${longitude.toFixed(4)}`
  const cached = forecastCache.get(key)
  if (cached && Date.now() - cached.retrievedAt < FORECAST_CACHE_TTL) {
    return cached.forecast
  }
  return null
}

function setCachedForecast(latitude: number, longitude: number, forecast: WeatherForecast) {
  const key = `${latitude.toFixed(4)},${longitude.toFixed(4)}`
  forecastCache.set(key, { forecast, retrievedAt: Date.now() })
  // Limit cache size
  if (forecastCache.size > 50) {
    const oldest = Array.from(forecastCache.entries())
      .sort((a, b) => a[1].retrievedAt - b[1].retrievedAt)[0]
    if (oldest) forecastCache.delete(oldest[0])
  }
}

export const useForecastStore = create<ForecastState>((set, get) => ({
  status: 'idle',
  forecast: null,
  retrievedAt: null,
  error: '',
  placeForecast: null,
  placeStatus: 'idle',
  placeError: '',
  placeKey: null,
  refresh: async () => {
    if (inFlight) return
    inFlight = true
    set({ status: 'loading' })
    try {
      const point = target()
      // Check cache first
      const cached = getCachedForecast(point.latitude, point.longitude)
      if (cached) {
        set({ status: 'ready', forecast: cached, retrievedAt: Date.now(), error: '' })
      } else {
        const forecast = await fetchForecast(point.latitude, point.longitude)
        setCachedForecast(point.latitude, point.longitude, forecast)
        if (get().status === 'loading')
          set({ status: 'ready', forecast, retrievedAt: Date.now(), error: '' })
      }
    } catch (error) {
      set({
        status: 'error',
        error: error instanceof Error ? error.message : 'Forecast unavailable',
      })
    } finally {
      inFlight = false
    }
  },
  loadPlace: (latitude, longitude) => {
    const key = `${latitude.toFixed(4)},${longitude.toFixed(4)}`
    if (get().placeKey === key && get().placeStatus === 'ready')
      return Promise.resolve()
    // Check cache first
    const cached = getCachedForecast(latitude, longitude)
    if (cached) {
      set({ placeStatus: 'ready', placeForecast: cached, placeError: '' })
      return Promise.resolve()
    }
    // Queue the newest request; a fetch already in flight finishes first and
    // its result is discarded if a newer place was requested meanwhile.
    placePending = { latitude, longitude, key }
    set({ placeKey: key, placeStatus: 'loading', placeError: '' })
    if (placeInFlight) return Promise.resolve()
    placeInFlight = true
    return (async () => {
      try {
        while (placePending) {
          const job = placePending
          placePending = null
          try {
            const forecast = await fetchForecast(job.latitude, job.longitude)
            setCachedForecast(job.latitude, job.longitude, forecast)
            if (get().placeKey === job.key)
              set({
                placeStatus: 'ready',
                placeForecast: forecast,
                placeError: '',
              })
          } catch (error) {
            if (get().placeKey === job.key)
              set({
                placeStatus: 'error',
                placeError:
                  error instanceof Error
                    ? error.message
                    : 'Weather unavailable',
              })
          }
        }
      } finally {
        placeInFlight = false
      }
    })()
  },
}))

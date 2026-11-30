import { useEffect } from 'react'
import { useEarthquakeStore } from '../store/earthquakeStore'
import { useHazardStore } from '../store/hazardStore'
import { useEonetStore } from '../store/eonetStore'
import { useFlightStore } from '../store/flightStore'
import { useVesselStore } from '../store/vesselStore'

/** Monitoring follows page visibility, never the currently selected sidebar tab. */
export function MonitoringLifecycle() {
  const earthquakes = useEarthquakeStore((state) => state.enabled)
  const quakeRange = useEarthquakeStore((state) => state.feedRange)
  const hazards = useHazardStore((state) => state.enabled)
  const eonet = useEonetStore((state) => state.enabled)
  const flights = useFlightStore((state) => state.enabled)
  const vessels = useVesselStore((state) => state.enabled)
  useEffect(() => {
    // The AIS WebSocket is push-based; open it once when enabled.
    if (vessels) useVesselStore.getState().connect()
  }, [vessels])
  useEffect(() => {
    if (!earthquakes) return
    const interval = quakeRange === 'month' ? 15 * 60_000 : 60_000
    const refresh = () => {
      if (document.visibilityState === 'visible')
        void useEarthquakeStore.getState().refresh()
    }
    const initial = setTimeout(refresh, 500)
    const timer = setInterval(refresh, interval)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      clearTimeout(initial)
      clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [earthquakes, quakeRange])
  useEffect(() => {
    if (!hazards) return
    const refresh = () => {
      if (document.visibilityState === 'visible')
        void useHazardStore.getState().refresh()
    }
    const initial = setTimeout(refresh, 700)
    const timer = setInterval(refresh, 300_000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      clearTimeout(initial)
      clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [hazards])
  useEffect(() => {
    if (!eonet) return
    const refresh = () => {
      if (document.visibilityState === 'visible')
        void useEonetStore.getState().refresh()
    }
    const initial = setTimeout(refresh, 900)
    const timer = setInterval(refresh, 15 * 60_000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      clearTimeout(initial)
      clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [eonet])
  useEffect(() => {
    if (!flights) return
    const refresh = () => {
      if (document.visibilityState === 'visible')
        void useFlightStore.getState().refresh()
    }
    const initial = setTimeout(refresh, 1100)
    const timer = setInterval(refresh, 20_000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      clearTimeout(initial)
      clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [flights])
  return null
}

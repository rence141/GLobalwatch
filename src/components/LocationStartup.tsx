import { useEffect } from 'react'
import { useDashboardStore } from '../store/dashboardStore'
import { navigateTo } from '../cesium/navigation'
import { setUserLocation } from '../cesium/userLocation'

let locationRequest: Promise<GeolocationPosition> | undefined

/** One location fix per page load, without tracking or persisting coordinates. */
export function LocationStartup() {
  useEffect(() => {
    if (!navigator.geolocation || !window.isSecureContext) return
    let active = true
    const initialArea = useDashboardStore.getState().area
    locationRequest ??= new Promise((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(resolve, reject, {
        enableHighAccuracy: false, maximumAge: 300_000, timeout: 12_000,
      })
    })
    void locationRequest.then(({ coords }) => {
      const state = useDashboardStore.getState()
      // Don't replace an area the user chose while permission was pending.
      if (!active || state.area !== initialArea || state.selecting) return
      const { latitude, longitude } = coords
      setUserLocation(latitude, longitude)
      const wrap = (n: number) => ((n + 540) % 360) - 180
      // Stop at a country-scale overview while keeping the location pin centered.
      const latitudeSpan = 12
      const span = Math.min(90, 12 / Math.max(0.15, Math.cos(latitude * Math.PI / 180)))
      const bounds = {
        west: wrap(longitude - span), east: wrap(longitude + span),
        south: Math.max(-90, latitude - latitudeSpan), north: Math.min(90, latitude + latitudeSpan),
      }
      state.setArea({ name: 'Near you', origin: 'custom', bounds, hideBoundary: true }, false)
      navigateTo({ type: 'bounds', ...bounds, duration: 12 })
    }).catch(() => {
      // Denied, timed-out or unavailable: keep the current map usable.
    })
    return () => { active = false }
  }, [])
  return null
}

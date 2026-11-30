import { useEffect, useState } from 'react'
import type { GeoPolygonGeometry } from './area'
import { getCachedCountryPolygon, loadEezPolygons } from './eez'
import type { FocusArea } from '../store/dashboardStore'

/** Returns the simplified EEZ / land-union polygon for a reference country, loading it on demand. */
export function useCountryPolygon(area: FocusArea): GeoPolygonGeometry | null {
  const [loaded, setLoaded] = useState<Record<string, GeoPolygonGeometry> | null>(
    null,
  )
  useEffect(() => {
    if (area.origin !== 'reference' || getCachedCountryPolygon(area.name)) {
      return
    }
    let active = true
    loadEezPolygons()
      .then((polygons) => {
        if (active) setLoaded(polygons)
      })
      .catch(() => {
        /* Fallback to rectangular bounds when EEZ polygons are unavailable. */
      })
    return () => {
      active = false
    }
  }, [area])

  if (area.origin !== 'reference') return null
  return getCachedCountryPolygon(area.name) ?? loaded?.[area.name] ?? null
}

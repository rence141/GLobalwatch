import { appConfig } from '../config/app'
import type { GeoPolygonGeometry } from './area'

interface EezPolygonsPayload {
  polygons?: Record<string, GeoPolygonGeometry>
}

let cachedPolygons: Record<string, GeoPolygonGeometry> | null = null
let pending: Promise<Record<string, GeoPolygonGeometry>> | undefined

function isPolygonGeometry(value: unknown): value is GeoPolygonGeometry {
  if (!value || typeof value !== 'object') return false
  const g = value as Partial<GeoPolygonGeometry>
  return (
    (g.type === 'Polygon' || g.type === 'MultiPolygon') &&
    Array.isArray(g.coordinates)
  )
}

/**
 * Loads the simplified per-country EEZ / land-union polygons on demand.
 * Not fetched on initial global overview startup so initial load stays lightweight.
 */
export function loadEezPolygons(): Promise<Record<string, GeoPolygonGeometry>> {
  if (cachedPolygons) return Promise.resolve(cachedPolygons)
  pending ??= fetch(`${import.meta.env.BASE_URL}data/eez-polygons.json`, {
    signal: AbortSignal.timeout(appConfig.referenceRequestTimeoutMs),
  })
    .then(async (response) => {
      if (!response.ok) {
        throw new Error(`EEZ polygon data failed (${response.status})`)
      }
      const payload = (await response.json()) as EezPolygonsPayload
      if (
        !payload ||
        typeof payload.polygons !== 'object' ||
        !payload.polygons
      ) {
        throw new Error('Invalid EEZ polygon dataset')
      }
      const validated: Record<string, GeoPolygonGeometry> = {}
      for (const [name, geometry] of Object.entries(payload.polygons)) {
        if (isPolygonGeometry(geometry)) validated[name] = geometry
      }
      cachedPolygons = validated
      return validated
    })
    .catch((error: unknown) => {
      pending = undefined
      throw error
    })
  return pending
}

export function getCachedCountryPolygon(
  name: string,
): GeoPolygonGeometry | null {
  return cachedPolygons?.[name] ?? null
}

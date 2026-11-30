import {
  areaContainsPoint,
  type Bounds,
  type GeoPolygonGeometry,
} from '../data/area'

/**
 * Memoized areaContainsPoint. Event coordinates and reference-area polygons
 * are static, but the naive test ray-casts every polygon vertex per point —
 * thousands of events × thousands of vertices froze the UI on every redraw.
 * Results are cached per area signature + rounded coordinate (~10 m), which
 * is well inside the precision these feeds provide.
 */

interface AreaLike {
  origin: 'global' | 'reference' | 'custom'
  name: string
  bounds: Bounds
}

const cache = new Map<string, boolean>()
const MAX_ENTRIES = 200_000

export function areaContainsPointCached(
  area: AreaLike,
  longitude: number,
  latitude: number,
  polygon: GeoPolygonGeometry | null,
): boolean {
  const key = `${area.origin}|${area.name}|${area.bounds.west},${area.bounds.south},${area.bounds.east},${area.bounds.north}|${longitude.toFixed(4)}|${latitude.toFixed(4)}`
  const hit = cache.get(key)
  if (hit !== undefined) return hit
  const result = areaContainsPoint(area, longitude, latitude, polygon)
  if (cache.size >= MAX_ENTRIES) cache.clear()
  cache.set(key, result)
  return result
}

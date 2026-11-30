export interface Bounds {
  west: number
  south: number
  east: number
  north: number
}
export interface GeoPoint {
  longitude: number
  latitude: number
}
export type LngLat = [number, number]
export type GeoPolygonGeometry =
  | { type: 'Polygon'; coordinates: LngLat[][] }
  | { type: 'MultiPolygon'; coordinates: LngLat[][][] }

function pointInRing(
  longitude: number,
  latitude: number,
  ring: readonly LngLat[],
): boolean {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]
    const [xj, yj] = ring[j]
    const intersects =
      yi > latitude !== yj > latitude &&
      longitude < ((xj - xi) * (latitude - yi)) / (yj - yi) + xi
    if (intersects) inside = !inside
  }
  return inside
}

function pointInPolygonRings(
  longitude: number,
  latitude: number,
  rings: readonly LngLat[][],
): boolean {
  if (rings.length === 0 || !pointInRing(longitude, latitude, rings[0])) {
    return false
  }
  for (let i = 1; i < rings.length; i++) {
    if (pointInRing(longitude, latitude, rings[i])) return false
  }
  return true
}

/** Tests whether a coordinate lies inside a GeoJSON Polygon or MultiPolygon (respecting holes). */
export function pointInGeometry(
  geometry: GeoPolygonGeometry,
  longitude: number,
  latitude: number,
): boolean {
  if (geometry.type === 'Polygon') {
    return pointInPolygonRings(longitude, latitude, geometry.coordinates)
  }
  return geometry.coordinates.some((polygon) =>
    pointInPolygonRings(longitude, latitude, polygon),
  )
}

/**
 * Vertex count and lon/lat span of a GeoJSON Polygon/MultiPolygon. Used to
 * reject footprints too complex for Cesium polygon tessellation — huge or
 * dense geometries make the geometry worker throw
 * "Too many properties to enumerate" in computeRhumbLineSubdivision.
 */
export function geometryStats(geometry: GeoPolygonGeometry): {
  vertices: number
  span: number
} {
  let vertices = 0
  let west = Infinity
  let east = -Infinity
  let south = Infinity
  let north = -Infinity
  const visit = (point: LngLat) => {
    vertices++
    const [lon, lat] = point
    if (lon < west) west = lon
    if (lon > east) east = lon
    if (lat < south) south = lat
    if (lat > north) north = lat
  }
  const walkRing = (ring: readonly LngLat[]) => {
    for (const point of ring) visit(point)
  }
  if (geometry.type === 'Polygon') {
    for (const ring of geometry.coordinates) walkRing(ring)
  } else {
    for (const polygon of geometry.coordinates)
      for (const ring of polygon) walkRing(ring)
  }
  if (!Number.isFinite(west)) return { vertices: 0, span: 0 }
  return { vertices, span: Math.max(east - west, north - south) }
}

export function areaContainsPoint(
  area: {
    origin: 'global' | 'reference' | 'custom'
    bounds: Bounds
  },
  longitude: number,
  latitude: number,
  polygon: GeoPolygonGeometry | null = null,
): boolean {
  if (!containsPoint(area.bounds, longitude, latitude)) return false
  if (area.origin === 'reference' && polygon) {
    return pointInGeometry(polygon, longitude, latitude)
  }
  return true
}

export function isBounds(value: unknown): value is Bounds {
  if (!value || typeof value !== 'object') return false
  const b = value as Bounds
  return (
    [b.west, b.south, b.east, b.north].every(Number.isFinite) &&
    b.west >= -180 &&
    b.west <= 180 &&
    b.east >= -180 &&
    b.east <= 180 &&
    b.south >= -90 &&
    b.north <= 90 &&
    b.south < b.north &&
    b.west !== b.east &&
    !(b.west === 180 && b.east === -180)
  )
}
export function containsPoint(
  bounds: Bounds,
  longitude: number,
  latitude: number,
): boolean {
  return (
    latitude >= bounds.south &&
    latitude <= bounds.north &&
    (bounds.west <= bounds.east
      ? longitude >= bounds.west && longitude <= bounds.east
      : longitude >= bounds.west || longitude <= bounds.east)
  )
}
export function boundsFromCorners(a: GeoPoint, b: GeoPoint): Bounds {
  const crossesDateline = Math.abs(a.longitude - b.longitude) > 180
  const low = Math.min(a.longitude, b.longitude),
    high = Math.max(a.longitude, b.longitude)
  const result = {
    west: crossesDateline ? high : low,
    east: crossesDateline ? low : high,
    south: Math.min(a.latitude, b.latitude),
    north: Math.max(a.latitude, b.latitude),
  }
  if (!isBounds(result))
    throw new Error(
      'Choose two different corners with nonzero width and height.',
    )
  return result
}

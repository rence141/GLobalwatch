import type { GeoPoint } from '../data/area'

export const EARTH_RADIUS_KM = 6371.0088

export function haversineKm(a: GeoPoint, b: GeoPoint): number {
  const toRad = Math.PI / 180
  const dLat = (b.latitude - a.latitude) * toRad
  const dLon = (b.longitude - a.longitude) * toRad
  const lat1 = a.latitude * toRad
  const lat2 = b.latitude * toRad
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)))
}

export function bearingDeg(a: GeoPoint, b: GeoPoint): number {
  const toRad = Math.PI / 180
  const lat1 = a.latitude * toRad
  const lat2 = b.latitude * toRad
  const dLon = (b.longitude - a.longitude) * toRad
  const y = Math.sin(dLon) * Math.cos(lat2)
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon)
  return (Math.atan2(y, x) * 180) / Math.PI
}

const COMPASS = [
  'N',
  'NNE',
  'NE',
  'ENE',
  'E',
  'ESE',
  'SE',
  'SSE',
  'S',
  'SSW',
  'SW',
  'WSW',
  'W',
  'WNW',
  'NW',
  'NNW',
]

export function compass(degrees: number | null): string {
  if (degrees === null || !Number.isFinite(degrees)) return '—'
  return COMPASS[Math.round(((degrees % 360) + 360) % 360 / 22.5) % 16]
}

export function offsetPoint(
  point: GeoPoint,
  distanceKm: number,
  bearing: number,
): GeoPoint {
  const toRad = Math.PI / 180
  const angular = distanceKm / EARTH_RADIUS_KM
  const direction = bearing * toRad
  const lat1 = point.latitude * toRad
  const lon1 = point.longitude * toRad
  const lat2 = Math.asin(
    Math.sin(lat1) * Math.cos(angular) +
      Math.cos(lat1) * Math.sin(angular) * Math.cos(direction),
  )
  const lon2 =
    lon1 +
    Math.atan2(
      Math.sin(direction) * Math.sin(angular) * Math.cos(lat1),
      Math.cos(angular) - Math.sin(lat1) * Math.sin(lat2),
    )
  return {
    latitude: (lat2 * 180) / Math.PI,
    longitude: ((((lon2 * 180) / Math.PI + 540) % 360) - 180),
  }
}

export function formatNumber(
  value: number | null | undefined,
  digits = 1,
): string {
  if (value === null || value === undefined || !Number.isFinite(value))
    return 'Unavailable'
  return value.toLocaleString(undefined, {
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  })
}

export function formatDistance(km: number | null): string {
  if (km === null || !Number.isFinite(km)) return 'Unavailable'
  if (km < 1) return `${Math.round(km * 1000)} m`
  if (km < 10) return `${km.toFixed(1)} km`
  return `${Math.round(km).toLocaleString()} km`
}

export function formatCoord(latitude: number, longitude: number): string {
  const lat = `${Math.abs(latitude).toFixed(4)}°${latitude >= 0 ? 'N' : 'S'}`
  const lon = `${Math.abs(longitude).toFixed(4)}°${longitude >= 0 ? 'E' : 'W'}`
  return `${lat}, ${lon}`
}

export function formatUtc(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return 'Not supplied'
  return new Date(value).toISOString().replace('T', ' ').slice(0, 16) + ' UTC'
}

export function formatShortDate(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return 'Not supplied'
  return new Date(value).toISOString().slice(0, 10)
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

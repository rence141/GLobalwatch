/**
 * Context-aware inspection data adapters.
 *
 * Every fetcher returns real provider data or an explicit failure — nothing
 * is fabricated. Sections are cached per provider freshness and results for
 * superseded selections are discarded by the store's generation token.
 */

export interface GeoPoint {
  longitude: number
  latitude: number
}

export type SectionStatus = 'loading' | 'ready' | 'error' | 'unavailable'

export interface Section<T> {
  status: SectionStatus
  data: T | null
  error: string
  retrievedAt: number | null
}

export const loading = <T>(): Section<T> => ({
  status: 'loading',
  data: null,
  error: '',
  retrievedAt: null,
})

export const ready = <T>(data: T): Section<T> => ({
  status: 'ready',
  data,
  error: '',
  retrievedAt: Date.now(),
})

export const failed = <T>(error: string): Section<T> => ({
  status: 'error',
  data: null,
  error,
  retrievedAt: null,
})

export const unavailable = <T>(reason: string): Section<T> => ({
  status: 'unavailable',
  data: null,
  error: reason,
  retrievedAt: null,
})

/* ------------------------------------------------------------------ */
/* Reverse geocoding — BigDataCloud client API (free, CORS, no key).  */
/* OSM-derived; locality names are not official Philippine naming.    */
/* ------------------------------------------------------------------ */

export interface GeoAddress {
  displayName: string
  city: string | null
  locality: string | null
  subdivision: string | null
  country: string | null
  postcode: string | null
}

interface CacheEntry {
  at: number
  value: unknown
}
const caches = new Map<string, CacheEntry[]>()

function cacheGet<T>(key: string, ttlMs: number): T | undefined {
  const entries = caches.get(key)
  if (!entries?.length) return undefined
  const latest = entries[entries.length - 1]
  if (Date.now() - latest.at > ttlMs) return undefined
  return latest.value as T
}

function cacheSet(key: string, value: unknown) {
  const entries = caches.get(key) ?? []
  entries.push({ at: Date.now(), value })
  if (entries.length > 20) entries.shift()
  caches.set(key, entries)
}

/** Keep address cache entries close to the actual selected point. */
const geoKey = (p: GeoPoint) =>
  `geo:${p.latitude.toFixed(5)},${p.longitude.toFixed(5)}`

export async function fetchAddress(
  point: GeoPoint,
): Promise<GeoAddress> {
  const cached = cacheGet<GeoAddress>(geoKey(point), 24 * 60 * 60_000)
  if (cached) return cached
  const params = new URLSearchParams({
    latitude: point.latitude.toFixed(5),
    longitude: point.longitude.toFixed(5),
    localityLanguage: 'en',
  })
  const response = await fetch(
    `https://api.bigdatacloud.net/data/reverse-geocode-client?${params}`,
    { signal: AbortSignal.timeout(15_000) },
  )
  if (!response.ok)
    throw new Error(`Reverse geocoding failed (${response.status})`)
  const data = (await response.json()) as Record<string, unknown>
  const text = (key: string) => {
    const value = data[key]
    return typeof value === 'string' && value.trim() ? value.trim() : null
  }
  const localityInfo = data.localityInfo as { administrative?: unknown[] } | undefined
  const administrative = (Array.isArray(localityInfo?.administrative) ? localityInfo.administrative : [])
    .filter((entry): entry is { name: string; adminLevel: number } => {
      if (!entry || typeof entry !== 'object') return false
      const item = entry as Record<string, unknown>
      return typeof item.name === 'string' && !!item.name.trim() &&
        typeof item.adminLevel === 'number' && Number.isFinite(item.adminLevel)
    })
    .sort((a, b) => b.adminLevel - a.adminLevel)
    .map(entry => entry.name.trim())
  const parts = [...new Set([
    text('city') ?? text('locality'),
    ...administrative,
    text('principalSubdivision'),
    text('countryName'),
  ].filter(Boolean))]
  const address: GeoAddress = {
    displayName: parts.length ? parts.join(', ') : 'Unnamed location',
    city: text('city'),
    locality: text('locality'),
    subdivision: text('principalSubdivision'),
    country: text('countryName'),
    postcode: text('postcode'),
  }
  cacheSet(geoKey(point), address)
  return address
}

/* ------------------------------------------------------------------ */
/* Weather — Open-Meteo current conditions (model output, ~9 km).      */
/* ------------------------------------------------------------------ */

export interface Conditions {
  time: string | null
  temperatureC: number | null
  apparentC: number | null
  humidity: number | null
  weatherCode: number | null
  windKmh: number | null
  windDirection: number | null
  precipitationMm: number | null
  pressureHpa: number | null
  cloudCoverPct: number | null
  timezone: string
}

const num = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) ? value : null
const str = (value: unknown) =>
  typeof value === 'string' && value ? value : null

const wxKey = (p: GeoPoint) =>
  `wx:${p.latitude.toFixed(1)},${p.longitude.toFixed(1)}`

export async function fetchConditions(
  point: GeoPoint,
): Promise<Conditions> {
  const cached = cacheGet<Conditions>(wxKey(point), 15 * 60_000)
  if (cached) return cached
  const params = new URLSearchParams({
    latitude: point.latitude.toFixed(4),
    longitude: point.longitude.toFixed(4),
    current:
      'temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,wind_direction_10m,precipitation,surface_pressure,cloud_cover',
    timezone: 'auto',
  })
  const response = await fetch(
    `https://api.open-meteo.com/v1/forecast?${params}`,
    { signal: AbortSignal.timeout(15_000) },
  )
  if (!response.ok)
    throw new Error(`Weather request failed (${response.status})`)
  const data = (await response.json()) as Record<string, unknown>
  const current = (data.current ?? {}) as Record<string, unknown>
  const conditions: Conditions = {
    time: str(current.time),
    temperatureC: num(current.temperature_2m),
    apparentC: num(current.apparent_temperature),
    humidity: num(current.relative_humidity_2m),
    weatherCode: num(current.weather_code),
    windKmh: num(current.wind_speed_10m),
    windDirection: num(current.wind_direction_10m),
    precipitationMm: num(current.precipitation),
    pressureHpa: num(current.surface_pressure),
    cloudCoverPct: num(current.cloud_cover),
    timezone: str(data.timezone) ?? 'UTC',
  }
  cacheSet(wxKey(point), conditions)
  return conditions
}

/* ------------------------------------------------------------------ */
/* Elevation — Open-Meteo elevation (AWSTOE-derived, ~90 m posting).   */
/* Cross pattern derives slope/aspect; transect gives a profile.      */
/* ------------------------------------------------------------------ */

export interface Elevation {
  elevationM: number | null
  slopePct: number | null
  aspectDeg: number | null
  profile: { distanceKm: number; elevationM: number }[]
}

const elevKey = (p: GeoPoint) =>
  `elev:${p.latitude.toFixed(1)},${p.longitude.toFixed(1)}`

const METERS_PER_DEG_LAT = 111_320

async function elevations(
  points: GeoPoint[],
): Promise<(number | null)[]> {
  const params = new URLSearchParams({
    latitude: points.map((p) => p.latitude.toFixed(5)).join(','),
    longitude: points.map((p) => p.longitude.toFixed(5)).join(','),
  })
  const response = await fetch(
    `https://api.open-meteo.com/v1/elevation?${params}`,
    { signal: AbortSignal.timeout(15_000) },
  )
  if (!response.ok)
    throw new Error(`Elevation request failed (${response.status})`)
  const data = (await response.json()) as { elevation?: unknown }
  const list = Array.isArray(data.elevation)
    ? data.elevation
    : [data.elevation]
  return list.map((v) => (typeof v === 'number' && Number.isFinite(v) ? v : null))
}

export async function fetchElevation(point: GeoPoint): Promise<Elevation> {
  const cached = cacheGet<Elevation>(elevKey(point), 24 * 60 * 60_000)
  if (cached) return cached

  // Gradient cross (~550 m legs) + north–south transect (~±4.4 km).
  const d = 0.005
  const cross: GeoPoint[] = [
    point,
    { latitude: point.latitude + d, longitude: point.longitude },
    { latitude: point.latitude - d, longitude: point.longitude },
    { latitude: point.latitude, longitude: point.longitude + d },
    { latitude: point.latitude, longitude: point.longitude - d },
  ]
  const transect: GeoPoint[] = Array.from({ length: 7 }, (_, i) => ({
    latitude: point.latitude + (i - 3) * 0.04,
    longitude: point.longitude,
  }))
  const [crossVals, transectVals] = await Promise.all([
    elevations(cross),
    elevations(transect),
  ])
  const [center, north, south, east, west] = crossVals
  const cosLat = Math.cos((point.latitude * Math.PI) / 180)
  const legM = d * METERS_PER_DEG_LAT
  const legEwM = d * METERS_PER_DEG_LAT * Math.max(cosLat, 0.01)

  let slopePct: number | null = null
  let aspectDeg: number | null = null
  if (
    center !== null &&
    north !== null &&
    south !== null &&
    east !== null &&
    west !== null
  ) {
    const dzdx = (east - west) / (2 * legEwM) // rise per metre east
    const dzdy = (north - south) / (2 * legM) // rise per metre north
    const gradient = Math.hypot(dzdx, dzdy)
    slopePct = Math.round(gradient * 1000) / 10
    // Aspect = compass direction of steepest descent.
    if (gradient > 1e-6) {
      const downDeg =
        (Math.atan2(-dzdx, -dzdy) * 180) / Math.PI
      aspectDeg = ((downDeg % 360) + 360) % 360
    } else {
      aspectDeg = null // flat — no meaningful aspect
    }
  }

  const profile = transectVals
    .map((elevationM, i) => ({
      distanceKm: Math.round((i - 3) * 0.04 * (METERS_PER_DEG_LAT / 1000) * 10) / 10,
      elevationM: elevationM ?? NaN,
    }))
    .filter((p) => Number.isFinite(p.elevationM)) as {
    distanceKm: number
    elevationM: number
  }[]

  const result: Elevation = {
    elevationM: center ?? null,
    slopePct,
    aspectDeg,
    profile,
  }
  cacheSet(elevKey(point), result)
  return result
}

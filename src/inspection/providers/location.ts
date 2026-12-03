import { cached, fetchJson } from '../cache'
import { throwIfAborted } from '../cache'
import type { GeocodeResult, InspectionPoint } from '../types'

const TTL_MS = 7 * 24 * 60 * 60_000

const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value.trim() : null
const number = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null

function normalize(
  value: unknown,
  point: InspectionPoint,
): GeocodeResult | null {
  if (!value || typeof value !== 'object') return null
  const data = value as Record<string, unknown>
  const name = text(data.name)
  if (!name && !text(data.displayName)) return null
  return {
    latitude: number(data.latitude) ?? point.latitude,
    longitude: number(data.longitude) ?? point.longitude,
    displayName:
      text(data.displayName) ??
      name ??
      `${point.latitude.toFixed(4)}, ${point.longitude.toFixed(4)}`,
    name:
      name ??
      text(data.displayName) ??
      `${point.latitude.toFixed(4)}, ${point.longitude.toFixed(4)}`,
    road: text(data.road),
    neighbourhood: text(data.neighbourhood),
    suburb: text(data.suburb),
    city: text(data.city),
    district: text(data.district),
    region: text(data.region),
    postcode: text(data.postcode),
    country: text(data.country),
    countryCode: text(data.countryCode),
    category: text(data.category),
    type: text(data.type),
    placeRank: number(data.placeRank),
    osmType: text(data.osmType),
    osmId: text(data.osmId),
    licence:
      text(data.licence) ?? 'Data © OpenStreetMap contributors, ODbL 1.0',
    attribution: text(data.attribution) ?? '© OpenStreetMap contributors',
    retrievedAt: number(data.retrievedAt) ?? Date.now(),
    stale: data.stale === true,
  }
}

function directUrl(point: InspectionPoint): string {
  const params = new URLSearchParams({
    format: 'jsonv2',
    lat: point.latitude.toFixed(5),
    lon: point.longitude.toFixed(5),
    zoom: '18',
    addressdetails: '1',
    'accept-language': 'en',
  })
  return `https://nominatim.openstreetmap.org/reverse?${params}`
}

function directNormalize(
  value: unknown,
  point: InspectionPoint,
): GeocodeResult | null {
  if (!value || typeof value !== 'object') return null
  const data = value as Record<string, unknown>
  const address =
    data.address && typeof data.address === 'object'
      ? (data.address as Record<string, unknown>)
      : {}
  const name =
    text(data.name) ??
    text(address.road) ??
    text(address.neighbourhood) ??
    text(address.suburb) ??
    text(address.city) ??
    text(address.town) ??
    text(address.village) ??
    text(address.country) ??
    'Selected location'
  return {
    latitude: Number(data.lat) || point.latitude,
    longitude: Number(data.lon) || point.longitude,
    displayName: text(data.display_name) ?? name,
    name,
    road: text(address.road),
    neighbourhood: text(address.neighbourhood),
    suburb: text(address.suburb),
    city:
      text(address.city) ?? text(address.town) ?? text(address.village),
    district: text(address.city_district) ?? text(address.county),
    region: text(address.state) ?? text(address.region),
    postcode: text(address.postcode),
    country: text(address.country),
    countryCode: text(address.country_code)?.toUpperCase() ?? null,
    category: text(data.category),
    type: text(data.type),
    placeRank: Number.isFinite(Number(data.place_rank))
      ? Number(data.place_rank)
      : null,
    osmType: text(data.osm_type),
    osmId: text(data.osm_id),
    licence:
      text(data.licence) ?? 'Data © OpenStreetMap contributors, ODbL 1.0',
    attribution: '© OpenStreetMap contributors',
    retrievedAt: Date.now(),
    stale: false,
  }
}

export async function loadGeocode(
  point: InspectionPoint,
  signal: AbortSignal,
): Promise<{ data: GeocodeResult; stale: boolean; retrievedAt: number }> {
  const key = `geocode:${point.latitude.toFixed(4)},${point.longitude.toFixed(4)}`
  const result = await cached({
    key,
    ttlMs: TTL_MS,
    signal,
    load: async (requestSignal) => {
      throwIfAborted(requestSignal)
      try {
        const value = await fetchJson(
          `/api/inspection/geocode?lat=${point.latitude.toFixed(
            5,
          )}&lon=${point.longitude.toFixed(5)}`,
          {
            signal: requestSignal,
            timeoutMs: 9_000,
            headers: { Accept: 'application/json' },
          },
        )
        const parsed = normalize(value, point)
        if (parsed) return parsed
      } catch {
        // Static hosting may not expose the same-origin gateway. Try the
        // documented public endpoint directly before reporting unavailable.
      }
      throwIfAborted(requestSignal)
      const value = await fetchJson(directUrl(point), {
        signal: requestSignal,
        timeoutMs: 8_000,
        headers: { Accept: 'application/json' },
      })
      const parsed = directNormalize(value, point)
      if (!parsed) throw new Error('Reverse geocoder returned no location')
      return parsed
    },
  })
  return { data: result.value, stale: result.stale, retrievedAt: result.retrievedAt }
}

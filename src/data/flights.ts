/**
 * adsb.lol REST API v2 parser (community ADS-B exchange, no key required).
 * Only position reports with valid coordinates are kept; the feed is a
 * best-effort receiver network, not an official aviation authority feed.
 */

export interface FlightAircraft {
  id: string
  callsign: string
  registration: string | null
  aircraftType: string | null
  category: string | null
  latitude: number
  longitude: number
  altitudeFt: number | null
  altitudeM: number | null
  groundSpeedKt: number | null
  headingDeg: number | null
  squawk: string | null
  onGround: boolean
  seenSeconds: number | null
  distanceNm: number | null
}

export interface FlightSnapshot {
  retrievedAt: number
  centerLatitude: number
  centerLongitude: number
  radiusNm: number
  aircraft: FlightAircraft[]
  omitted: number
}

const finite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value)
const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value.trim() : null
const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' ? (value as Record<string, unknown>) : {}

const FT_TO_M = 0.3048
const MAX_AIRCRAFT = 800

export function parseFlightResponse(
  value: unknown,
  retrievedAt: number,
  centerLatitude: number,
  centerLongitude: number,
  radiusNm: number,
): FlightSnapshot {
  const ac = record(value).ac
  const list = Array.isArray(ac) ? ac : []
  const aircraft: FlightAircraft[] = []
  let omitted = 0
  for (const raw of list) {
    const ac = record(raw)
    const lat = ac.lat,
      lon = ac.lon
    if (
      !finite(lat) ||
      !finite(lon) ||
      Math.abs(lat) > 90 ||
      Math.abs(lon) > 180
    ) {
      omitted++
      continue
    }
    const altitudeFt = finite(ac.alt_baro) ? ac.alt_baro : null
    aircraft.push({
      id: text(ac.hex) ?? `${lat},${lon}`,
      callsign: text(ac.flight) ?? 'No callsign',
      registration: text(ac.r),
      aircraftType: text(ac.t),
      category: text(ac.category),
      latitude: lat,
      longitude: lon,
      altitudeFt,
      altitudeM: altitudeFt === null ? null : altitudeFt * FT_TO_M,
      groundSpeedKt: finite(ac.gs) ? ac.gs : null,
      headingDeg:
        finite(ac.track) && ac.track >= 0 && ac.track < 360
          ? ac.track
          : null,
      squawk:
        typeof ac.squawk === 'number'
          ? String(ac.squawk).padStart(4, '0')
          : null,
      onGround: ac.alt_baro === 'ground',
      seenSeconds: finite(ac.seen_pos) ? ac.seen_pos : null,
      distanceNm: finite(ac.dst) ? ac.dst : null,
    })
  }
  aircraft.sort((a, b) => (a.distanceNm ?? 1e9) - (b.distanceNm ?? 1e9))
  const trimmed = aircraft.length > MAX_AIRCRAFT
  if (trimmed) omitted += aircraft.length - MAX_AIRCRAFT
  return {
    retrievedAt,
    centerLatitude,
    centerLongitude,
    radiusNm,
    aircraft: aircraft.slice(0, MAX_AIRCRAFT),
    omitted,
  }
}

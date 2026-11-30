export interface EarthquakeReport {
  id: string
  longitude: number
  latitude: number
  depthKm: number | null
  magnitude: number | null
  place: string
  occurredAt: number
  updatedAt: number | null
  review: string
  eventType: string
  url: string | null
}
export interface EarthquakeSnapshot {
  generatedAt: number | null
  reports: EarthquakeReport[]
  omitted: number
}
const finite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value)
const timestamp = (value: unknown): value is number =>
  finite(value) && Math.abs(value) <= 8.64e15
function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object'
    ? (value as Record<string, unknown>)
    : {}
}
function sourceLink(value: unknown): string | null {
  if (typeof value !== 'string') return null
  try {
    const url = new URL(value)
    return url.protocol === 'https:' &&
      url.hostname === 'earthquake.usgs.gov' &&
      !url.username &&
      !url.password &&
      url.pathname.startsWith('/earthquakes/eventpage/')
      ? url.href
      : null
  } catch {
    return null
  }
}
export function parseEarthquakeFeed(value: unknown): EarthquakeSnapshot {
  const data = record(value)
  if (
    data.type !== 'FeatureCollection' ||
    !Array.isArray(data.features) ||
    (typeof record(data.metadata).status === 'number' &&
      record(data.metadata).status !== 200)
  )
    throw new Error('USGS returned an invalid feed')
  const reports: EarthquakeReport[] = [],
    ids = new Set<string>()
  let omitted = 0
  for (const raw of data.features) {
    const feature = record(raw),
      properties = record(feature.properties),
      geometry = record(feature.geometry)
    const point = geometry.coordinates
    if (
      typeof feature.id !== 'string' ||
      !feature.id ||
      ids.has(feature.id) ||
      geometry.type !== 'Point' ||
      !Array.isArray(point) ||
      !finite(point[0]) ||
      Math.abs(point[0]) > 180 ||
      !finite(point[1]) ||
      Math.abs(point[1]) > 90 ||
      !timestamp(properties.time)
    ) {
      omitted++
      continue
    }
    ids.add(feature.id)
    reports.push({
      id: feature.id,
      longitude: point[0],
      latitude: point[1],
      depthKm: finite(point[2]) ? point[2] : null,
      magnitude: finite(properties.mag) ? properties.mag : null,
      place:
        typeof properties.place === 'string'
          ? properties.place
          : 'Location not supplied',
      occurredAt: properties.time,
      updatedAt: timestamp(properties.updated) ? properties.updated : null,
      review:
        typeof properties.status === 'string'
          ? properties.status
          : 'not supplied',
      url: sourceLink(properties.url),
      eventType:
        typeof properties.type === 'string' ? properties.type : 'not supplied',
    })
  }
  reports.sort((a, b) => b.occurredAt - a.occurredAt)
  const generated = record(data.metadata).generated
  return {
    generatedAt: timestamp(generated) ? generated : null,
    reports,
    omitted,
  }
}
export function snapshotFreshness(
  generatedAt: number | null,
  now: number,
): 'recent' | 'stale' | 'unknown' {
  if (generatedAt === null || generatedAt > now + 5 * 60_000) return 'unknown'
  return now - generatedAt > 10 * 60_000 ? 'stale' : 'recent'
}

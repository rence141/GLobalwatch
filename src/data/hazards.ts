export const hazardTypes = ['FL', 'TC', 'VO'] as const
export type HazardType = (typeof hazardTypes)[number]
export const hazardNames: Record<HazardType, string> = {
  FL: 'Flood reports',
  TC: 'Cyclone reports',
  VO: 'Volcanic reports',
}
export const hazardColors: Record<HazardType, string> = {
  FL: '#38bdf8',
  TC: '#e879f9',
  VO: '#f87171',
}
export interface HazardReport {
  id: string
  type: HazardType
  title: string
  longitude: number
  latitude: number
  modified: string | null
  periodStart: string | null
  periodEnd: string | null
  source: string
  impactClass: string | null
  url: string | null
}
export interface HazardSnapshot {
  reports: HazardReport[]
  retrievedAt: number
  stale: boolean
  omitted: number
}
const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value.trim().slice(0, 250) : null
function reportLink(value: unknown): string | null {
  if (typeof value !== 'string') return null
  try {
    const url = new URL(value)
    return url.protocol === 'https:' &&
      ['gdacs.org', 'www.gdacs.org'].includes(url.hostname) &&
      url.pathname === '/report.aspx' &&
      !url.username &&
      !url.password
      ? url.href
      : null
  } catch {
    return null
  }
}
export function parseHazardFeed(
  value: unknown,
  type: HazardType,
): HazardSnapshot {
  const envelope = record(value),
    data = record(envelope.data)
  if (
    envelope.provider !== 'GDACS' ||
    typeof envelope.retrievedAt !== 'number' ||
    !Number.isFinite(envelope.retrievedAt) ||
    data.type !== 'FeatureCollection' ||
    !Array.isArray(data.features)
  )
    throw new Error('Invalid GDACS source response')
  const reports: HazardReport[] = [],
    seen = new Set<string>()
  let omitted = 0
  for (const raw of data.features) {
    const feature = record(raw),
      p = record(feature.properties),
      geometry = record(feature.geometry),
      coords = geometry.coordinates
    // Other map features may be model areas or alternate episode locations. Never relabel these as observed flood extent.
    if (
      p.eventtype !== type ||
      geometry.type !== 'Point' ||
      (p.Class !== 'Point_Centroid' && p.polygonlabel !== 'Centroid') ||
      !Array.isArray(coords) ||
      typeof coords[0] !== 'number' ||
      !Number.isFinite(coords[0]) ||
      Math.abs(coords[0]) > 180 ||
      typeof coords[1] !== 'number' ||
      !Number.isFinite(coords[1]) ||
      Math.abs(coords[1]) > 90 ||
      !['string', 'number'].includes(typeof p.eventid)
    ) {
      omitted++
      continue
    }
    const id = `${type}:${String(p.eventid)}`
    if (seen.has(id)) {
      omitted++
      continue
    }
    seen.add(id)
    reports.push({
      id,
      type,
      title:
        text(p.name) ?? text(p.description) ?? `${hazardNames[type]} location`,
      longitude: coords[0],
      latitude: coords[1],
      modified: text(p.datemodified),
      periodStart: text(p.fromdate),
      periodEnd: text(p.todate),
      source: text(p.source) ?? 'GDACS',
      impactClass: text(p.alertlevel),
      url: reportLink(record(p.url).report),
    })
  }
  return {
    reports,
    retrievedAt: envelope.retrievedAt,
    stale: envelope.stale === true,
    omitted,
  }
}
export function sourceTime(value: string | null): string {
  if (!value) return 'Not supplied'
  return /(?:Z|[+-]\d{2}:?\d{2})$/i.test(value)
    ? value
    : `${value} (source timezone not supplied)`
}

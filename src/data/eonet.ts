import type { CalamityType } from './calamity'
import type { GeoPolygonGeometry } from './area'

export type EonetCalamityType = Extract<
  CalamityType,
  'wildfire' | 'volcano' | 'flood' | 'landslide' | 'severe_storm'
>

/**
 * NASA EONET v3 natural event feed parser.
 * EONET is a curated event tracker, not a real-time sensor network or an
 * official warning feed. Events are treated as environmental observations.
 */

export interface EonetEvent {
  id: string
  calamityType: EonetCalamityType
  category: string
  title: string
  longitude: number
  latitude: number
  /** GeoJSON Polygon/MultiPolygon footprint when the source supplies one. */
  geometry: GeoPolygonGeometry | null
  observedAt: number | null
  link: string | null
}

export interface EonetSnapshot {
  events: EonetEvent[]
  retrievedAt: number
  omitted: number
}

/** EONET category id → internal calamity type. Unmapped categories are omitted. */
const CATEGORY_MAP: Record<string, EonetCalamityType> = {
  wildfires: 'wildfire',
  volcanoes: 'volcano',
  floods: 'flood',
  landslides: 'landslide',
  severeStorms: 'severe_storm',
}

const EONET_URL =
  'https://eonet.gsfc.nasa.gov/api/v3/events?status=open'

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' ? (value as Record<string, unknown>) : {}

const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value.trim().slice(0, 300) : null

function timestamp(value: unknown): number | null {
  if (typeof value !== 'string') return null
  const ms = Date.parse(value)
  return Number.isFinite(ms) ? ms : null
}

function eventLink(value: unknown): string | null {
  if (typeof value !== 'string') return null
  try {
    const url = new URL(value)
    return url.protocol === 'https:' ? url.href : null
  } catch {
    return null
  }
}

function stripHtml(value: string | null): string {
  return (value ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

const finite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value)

function ringOf(value: unknown): [number, number][] | null {
  if (!Array.isArray(value)) return null
  const ring: [number, number][] = []
  for (const coord of value) {
    if (
      !Array.isArray(coord) ||
      !finite(coord[0]) ||
      !finite(coord[1]) ||
      Math.abs(coord[0]) > 180 ||
      Math.abs(coord[1]) > 90
    )
      return null
    ring.push([coord[0], coord[1]])
  }
  return ring.length >= 4 ? ring : null
}

function geometryOf(value: unknown): {
  longitude: number
  latitude: number
  geometry: GeoPolygonGeometry | null
} | null {
  const g = record(value)
  const type = g.type
  if (type === 'Point') {
    const coords = g.coordinates
    if (
      !Array.isArray(coords) ||
      !finite(coords[0]) ||
      !finite(coords[1]) ||
      Math.abs(coords[0]) > 180 ||
      Math.abs(coords[1]) > 90
    )
      return null
    return { longitude: coords[0], latitude: coords[1], geometry: null }
  }
  if (type === 'Polygon' || type === 'MultiPolygon') {
    const coords = g.coordinates
    const polygons: [number, number][][][] = []
    const parts = type === 'Polygon' ? [coords] : coords
    if (!Array.isArray(parts)) return null
    let centroidLon = 0,
      centroidLat = 0,
      centroidCount = 0
    for (const polygon of parts) {
      if (!Array.isArray(polygon) || polygon.length === 0) return null
      const rings: [number, number][][] = []
      for (const ringValue of polygon) {
        const ring = ringOf(ringValue)
        if (!ring) return null
        rings.push(ring)
      }
      polygons.push(rings)
      const outer = rings[0]
      for (const [lon, lat] of outer) {
        centroidLon += lon
        centroidLat += lat
        centroidCount++
      }
    }
    if (!centroidCount) return null
    return {
      longitude: centroidLon / centroidCount,
      latitude: centroidLat / centroidCount,
      geometry:
        type === 'Polygon'
          ? { type: 'Polygon', coordinates: polygons[0] }
          : { type: 'MultiPolygon', coordinates: polygons },
    }
  }
  return null
}

export function parseEonetFeed(
  value: unknown,
  retrievedAt = Date.now(),
): EonetSnapshot {
  const data = record(value)
  if (!Array.isArray(data.events))
    throw new Error('EONET returned an invalid feed')
  const events: EonetEvent[] = [],
    seen = new Set<string>()
  let omitted = 0
  for (const raw of data.events) {
    const event = record(raw)
    const categories = Array.isArray(event.categories) ? event.categories : []
    const categoryId = categories
      .map((c) => text(record(c).id))
      .find((id): id is string => !!id && id in CATEGORY_MAP)
    const calamityType = categoryId ? CATEGORY_MAP[categoryId] : undefined
    const id = text(event.id)
    if (!calamityType || !id || seen.has(id)) {
      omitted++
      continue
    }
    // The last geometry entry is the most recent observation.
    const geometryList = Array.isArray(event.geometry) ? event.geometry : []
    const latest = geometryList.length ? geometryList[geometryList.length - 1] : null
    const located = latest ? geometryOf(latest) : null
    if (!located) {
      omitted++
      continue
    }
    seen.add(id)
    const categoryTitle =
      text(record(categories[0]).title) ?? categoryId ?? 'Natural event'
    events.push({
      id,
      calamityType,
      category: categoryTitle,
      title:
        stripHtml(text(event.title)) ||
        `${categoryTitle} — location not supplied`,
      longitude: located.longitude,
      latitude: located.latitude,
      geometry: located.geometry,
      observedAt: timestamp(record(latest).date),
      link: eventLink(event.link),
    })
  }
  return { events, retrievedAt, omitted }
}

export { EONET_URL }

import { cached, fetchJson } from '../cache'
import type { InspectionPoint, OsmSummary } from '../types'

const TTL_MS = 24 * 60 * 60_000

const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value.trim() : null
const number = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null

function normalize(value: unknown): OsmSummary | null {
  if (!value || typeof value !== 'object') return null
  const data = value as Record<string, unknown>
  const roads = Array.isArray(data.roads)
    ? data.roads
        .map((item) => {
          if (!item || typeof item !== 'object') return null
          const row = item as Record<string, unknown>
          return { name: text(row.name) ?? 'Unnamed', kind: text(row.kind) ?? 'road' }
        })
        .filter((item): item is { name: string; kind: string } => Boolean(item))
    : []
  const buildings = Array.isArray(data.buildings)
    ? data.buildings
        .map((item) => {
          if (!item || typeof item !== 'object') return null
          const row = item as Record<string, unknown>
          return { name: text(row.name), kind: text(row.kind) }
        })
        .filter(
          (item): item is { name: string | null; kind: string | null } =>
            Boolean(item),
        )
    : []
  const facilities = Array.isArray(data.facilities)
    ? data.facilities
        .map((item) => {
          if (!item || typeof item !== 'object') return null
          const row = item as Record<string, unknown>
          const name = text(row.name)
          const kind = text(row.kind)
          if (!name || !kind) return null
          return {
            name,
            kind,
            category: text(row.category) ?? undefined,
            building: row.building === true,
          }
        })
        .filter((item): item is NonNullable<typeof item> => Boolean(item))
    : []
  const landUse = Array.isArray(data.landUse)
    ? data.landUse
        .map((item) => {
          if (!item || typeof item !== 'object') return null
          const row = item as Record<string, unknown>
          const type = text(row.type)
          if (!type) return null
          return { type, name: text(row.name) }
        })
        .filter((item): item is { type: string; name: string | null } =>
          Boolean(item),
        )
    : []
  return {
    roads,
    roadCount: number(data.roadCount) ?? roads.length,
    buildings,
    buildingCount: number(data.buildingCount) ?? buildings.length,
    facilities,
    facilityCount: number(data.facilityCount) ?? facilities.length,
    landUse,
    landUseCount: number(data.landUseCount) ?? landUse.length,
    elementCount: number(data.elementCount) ?? 0,
    sourceUpdatedAt: number(data.sourceUpdatedAt),
    attribution: text(data.attribution) ?? '© OpenStreetMap contributors',
    licence: text(data.licence) ?? 'ODbL 1.0',
    source: text(data.source) ?? 'OpenStreetMap API 0.6',
    radiusMeters: number(data.radiusMeters) ?? 180,
    retrievedAt: number(data.retrievedAt) ?? Date.now(),
    stale: data.stale === true,
  }
}

export async function loadOsm(
  point: InspectionPoint,
  signal: AbortSignal,
  radiusMeters = 180,
): Promise<{ data: OsmSummary; stale: boolean; retrievedAt: number }> {
  const key = `osm:${point.latitude.toFixed(3)},${point.longitude.toFixed(
    3,
  )},${radiusMeters}`
  const result = await cached({
    key,
    ttlMs: TTL_MS,
    signal,
    load: async (requestSignal) => {
      const value = await fetchJson(
        `/api/inspection/osm?lat=${point.latitude.toFixed(
          5,
        )}&lon=${point.longitude.toFixed(5)}&radius=${radiusMeters}`,
        {
          signal: requestSignal,
          timeoutMs: 12_000,
          headers: { Accept: 'application/json' },
        },
      )
      const parsed = normalize(value)
      if (!parsed) throw new Error('Local map data returned no features')
      return parsed
    },
  })
  return { data: result.value, stale: result.stale, retrievedAt: result.retrievedAt }
}

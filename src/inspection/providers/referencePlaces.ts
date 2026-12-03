import { featureName, loadGeography, type GeoCollection } from '../../cesium/geography'
import { abortError } from '../cache'
import { haversineKm } from '../geo'
import type { InspectionPoint, ReferencePlace } from '../types'

const KIND_ORDER: ReferencePlace['kind'][] = ['city', 'airport', 'port']
const MAX_DISTANCE_KM: Record<ReferencePlace['kind'], number> = {
  city: 120,
  airport: 250,
  port: 250,
}

interface PlaceCandidate {
  kind: ReferencePlace['kind']
  name: string
  longitude: number
  latitude: number
}

function candidates(
  data: GeoCollection,
  kind: ReferencePlace['kind'],
): PlaceCandidate[] {
  return data.features
    .map((feature) => {
      const coordinates = feature.geometry.coordinates
      if (!Array.isArray(coordinates) || coordinates.length < 2) return null
      const longitude = Number(coordinates[0])
      const latitude = Number(coordinates[1])
      if (!Number.isFinite(longitude) || !Number.isFinite(latitude)) return null
      return {
        kind,
        name: featureName(feature),
        longitude,
        latitude,
      }
    })
    .filter((item): item is PlaceCandidate => Boolean(item))
}

/** Nearest bundled reference city/airport/port. This is reference data, not live. */
export async function loadReferencePlaces(
  point: InspectionPoint,
  signal: AbortSignal,
): Promise<ReferencePlace[]> {
  const ids = ['cities', 'airports', 'ports'] as const
  const settled = await Promise.allSettled(ids.map((id) => loadGeography(id)))
  if (signal.aborted) throw abortError()
  const nearest = new Map<ReferencePlace['kind'], ReferencePlace>()
  settled.forEach((result, index) => {
    if (result.status !== 'fulfilled') return
    const kind = KIND_ORDER[index]
    for (const candidate of candidates(result.value, kind)) {
      const distanceKm = haversineKm(point, candidate)
      if (distanceKm > MAX_DISTANCE_KM[kind]) continue
      const previous = nearest.get(kind)
      if (!previous || distanceKm < previous.distanceKm)
        nearest.set(kind, { ...candidate, distanceKm })
    }
  })
  return KIND_ORDER.map((kind) => nearest.get(kind)).filter(
    (place): place is ReferencePlace => Boolean(place),
  )
}

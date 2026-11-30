import { appConfig } from '../config/app'
import { providers, type GeographyId } from '../data/providers'
import { readCache, writeCache } from '../persistence/cache'
import { useProviderStore } from '../store/providerStore'

export interface GeoFeature {
  type: 'Feature'
  properties: Record<string, unknown>
  geometry: { type: string; coordinates: unknown }
}
export interface GeoCollection {
  type: 'FeatureCollection'
  features: GeoFeature[]
}
function isCollection(value: unknown): value is GeoCollection {
  if (!value || typeof value !== 'object') return false
  const data = value as Partial<GeoCollection>
  return (
    data.type === 'FeatureCollection' &&
    Array.isArray(data.features) &&
    data.features.every(
      (feature) =>
        feature?.type === 'Feature' &&
        feature.properties &&
        feature.geometry &&
        Array.isArray(feature.geometry.coordinates),
    )
  )
}
const cache = new Map<GeographyId, Promise<GeoCollection>>()
export function loadGeography(id: GeographyId): Promise<GeoCollection> {
  let pending = cache.get(id)
  if (!pending) {
    const update = useProviderStore.getState().update
    update(id, { state: 'loading', retrievedAt: null })
    pending = (async () => {
      const cacheId = `${appConfig.referenceCacheRevision}:${id}`
      const storedRequest = readCache<unknown>(cacheId).catch(() => undefined)
      // A blocked storage subsystem must not delay fetching the reference file.
      const stored = await Promise.race([
        storedRequest,
        new Promise<undefined>((resolve) => setTimeout(resolve, 80)),
      ])
      if (
        stored &&
        isCollection(stored.data) &&
        Number.isFinite(stored.retrievedAt) &&
        Date.now() - stored.retrievedAt < appConfig.referenceCacheMaxAgeMs
      ) {
        update(id, {
          state: 'cached',
          retrievedAt: stored.retrievedAt,
          message: 'Cached reference. Not current observations.',
        })
        return stored.data
      }
      try {
        const response = await fetch(
          `${import.meta.env.BASE_URL}${providers[id].url}`,
          { signal: AbortSignal.timeout(appConfig.referenceRequestTimeoutMs) },
        )
        if (!response.ok)
          throw new Error(`Reference data request failed (${response.status})`)
        const data: unknown = await response.json()
        if (!isCollection(data))
          throw new Error('Invalid geographic reference data')
        const retrievedAt = Date.now()
        // Rendering and search must never wait for an IndexedDB write to commit.
        void writeCache({ id: cacheId, retrievedAt, data }).catch(
          () => undefined,
        )
        update(id, { state: 'ready', retrievedAt })
        return data
      } catch (error) {
        const stored = await Promise.race([
          storedRequest,
          new Promise<undefined>((resolve) => setTimeout(resolve, 80)),
        ])
        if (
          stored &&
          isCollection(stored.data) &&
          Number.isFinite(stored.retrievedAt)
        ) {
          const stale =
            Date.now() - stored.retrievedAt > appConfig.referenceCacheMaxAgeMs
          update(id, {
            state: 'cached',
            retrievedAt: stored.retrievedAt,
            message: `${stale ? 'Stale cached reference' : 'Cached reference'}; source request failed. Not current observations.`,
          })
          return stored.data
        }
        update(id, {
          state: 'error',
          retrievedAt: null,
          message:
            error instanceof Error ? error.message : 'Reference unavailable',
        })
        throw error
      }
    })().catch((error: unknown) => {
      cache.delete(id)
      throw error
    })
    cache.set(id, pending)
  }
  return pending
}
export function featureName(feature: GeoFeature): string {
  return String(feature.properties.NAME ?? feature.properties.name ?? 'Unnamed')
}

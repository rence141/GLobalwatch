import { isAbortError } from './cache'
import { INSPECTION_MODES, enabledSupplementModes } from './modes'
import { cloudsCard, satelliteCard } from './providers/imagery'
import { floodCard, floodSupplement } from './providers/flood'
import { loadGeocode } from './providers/location'
import { seismicCard, seismicSupplement } from './providers/seismic'
import { streetCard, streetSupplement } from './providers/street'
import { terrainCard, terrainSupplement } from './providers/terrain'
import { weatherCard, weatherSupplement } from './providers/weather'
import type {
  GeocodeResult,
  InspectionCard,
  InspectionMode,
  InspectionPoint,
  InspectionStatus,
  Supplement,
} from './types'

export interface InspectionUpdate {
  place?: GeocodeResult | null
  placeStatus?: 'loading' | 'ready' | 'error'
  card?: InspectionCard
  supplement?: Supplement
}

function fallbackCard(
  mode: InspectionMode,
  error: string,
  status: InspectionStatus = 'error',
): InspectionCard {
  const definition = INSPECTION_MODES[mode]
  return {
    mode,
    title: definition.label,
    subtitle: status === 'unavailable' ? 'No data available' : 'Source request failed',
    metrics: [],
    sections: [],
    chart: null,
    metadata: [],
    source: {
      name: 'Unavailable',
      attribution: 'No source returned data',
      url: null,
      observedAt: null,
      observedLabel: 'Not available',
      retrievedAt: null,
      kind: 'reference',
      stale: false,
      limitations: 'No measurements are inferred when a source is unavailable.',
    },
    note:
      status === 'unavailable'
        ? 'This analysis is unavailable for the selected location. No values are inferred.'
        : 'The source request failed. Try again or choose another analysis mode.',
    status,
    error,
  }
}

async function loadPrimary(
  mode: InspectionMode,
  point: InspectionPoint,
  signal: AbortSignal,
): Promise<InspectionCard> {
  try {
    switch (mode) {
      case 'satellite':
        return await satelliteCard(point, signal)
      case 'clouds':
        return await cloudsCard(point, signal)
      case 'terrain':
        return await terrainCard(point, signal)
      case 'street':
        return await streetCard(point, signal)
      case 'flood':
        return await floodCard(point, signal)
      case 'weather':
        return await weatherCard(point, signal)
      case 'seismic':
        return await seismicCard(point, signal)
    }
  } catch (error) {
    if (isAbortError(error)) throw error
    return fallbackCard(
      mode,
      error instanceof Error ? error.message : 'Source unavailable',
    )
  }
}

async function loadSupplement(
  mode: InspectionMode,
  point: InspectionPoint,
  signal: AbortSignal,
): Promise<Supplement> {
  const title = INSPECTION_MODES[mode].label
  try {
    if (mode === 'satellite')
      return {
        mode,
        title,
        summary: 'Sentinel-2 cloudless 2024 · 10 m mosaic',
        status: 'ready',
      }
    if (mode === 'clouds')
      return {
        mode,
        title,
        summary: `VIIRS true-colour daily composite · ${new Date(
          Date.now() - 24 * 60 * 60_000,
        )
          .toISOString()
          .slice(0, 10)}`,
        status: 'ready',
      }
    if (mode === 'street') {
      const result = await streetSupplement(point, signal)
      return { mode, title, summary: result.summary, status: result.status }
    }
    if (mode === 'weather') {
      const result = await weatherSupplement(point, signal)
      return { mode, title, summary: result.summary, status: result.status }
    }
    if (mode === 'terrain') {
      const result = await terrainSupplement(point, signal)
      return { mode, title, summary: result.summary, status: result.status }
    }
    if (mode === 'flood') {
      const result = await floodSupplement(point, signal)
      return { mode, title, summary: result.summary, status: result.status }
    }
    const result = await seismicSupplement(point, signal)
    return { mode, title, summary: result.summary, status: result.status }
  } catch (error) {
    if (isAbortError(error)) throw error
    return {
      mode,
      title,
      summary: 'Source unavailable',
      status: 'error',
    }
  }
}

/**
 * Runs the primary analysis and the active supplementary analyses. The
 * primary card is emitted as soon as it is ready; supplements follow without
 * blocking the card. Every callback is ignored after cancellation.
 */
export async function inspectLocation(
  point: InspectionPoint,
  mode: InspectionMode,
  signal: AbortSignal,
  onUpdate: (update: InspectionUpdate) => void,
): Promise<void> {
  const emit = (update: InspectionUpdate) => {
    if (!signal.aborted) onUpdate(update)
  }

  void loadGeocode(point, signal)
    .then(({ data }) => emit({ place: data, placeStatus: 'ready' }))
    .catch((error: unknown) => {
      if (!isAbortError(error))
        emit({ place: null, placeStatus: 'error' })
    })

  const primary = loadPrimary(mode, point, signal)
    .then((card) => {
      emit({ card })
      return card
    })
    .catch((error: unknown) => {
      if (isAbortError(error)) return null
      const card = fallbackCard(
        mode,
        error instanceof Error ? error.message : 'Source unavailable',
      )
      emit({ card })
      return card
    })

  const supplements = enabledSupplementModes(mode).map((supplementMode) =>
    loadSupplement(supplementMode, point, signal)
      .then((supplement) => {
        emit({ supplement })
        return supplement
      })
      .catch((error: unknown) => {
        if (isAbortError(error)) return null
        const supplement: Supplement = {
          mode: supplementMode,
          title: INSPECTION_MODES[supplementMode].label,
          summary: 'Source unavailable',
          status: 'error',
        }
        emit({ supplement })
        return supplement
      }),
  )

  await Promise.allSettled([primary, ...supplements])
}

import { searchGfmScenesAt, type GfmScene } from '../../data/gfm'
import { cached, fetchJson, throwIfAborted } from '../cache'
import { formatNumber, formatShortDate, formatUtc } from '../geo'
import type {
  FloodPixel,
  FloodSceneSummary,
  FloodSummary,
  InspectionCard,
  InspectionPoint,
  RiverForecastDay,
} from '../types'

const FLOOD_TTL_MS = 10 * 60_000
const RIVER_TTL_MS = 60 * 60_000
const MAX_SCENES_SAMPLED = 4

const finite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value)
const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
const num = (value: unknown): number | null => (finite(value) ? value : null)

async function sampleCog(
  url: string,
  point: InspectionPoint,
  signal: AbortSignal,
): Promise<number | null> {
  try {
    const value = await fetchJson(
      `https://titiler.services.eodc.eu/cog/point/${point.longitude.toFixed(
        5,
      )},${point.latitude.toFixed(5)}?url=${encodeURIComponent(url)}`,
      { signal, timeoutMs: 15_000, headers: { Accept: 'application/json' } },
    )
    const data = record(value)
    const values = data.values
    if (!Array.isArray(values)) return null
    return num(values[0])
  } catch {
    return null
  }
}

async function sampleScene(
  scene: GfmScene,
  point: InspectionPoint,
  signal: AbortSignal,
): Promise<FloodSceneSummary | null> {
  if (!scene.cogUrl) return null
  const extent = await sampleCog(scene.cogUrl, point, signal)
  if (extent === null) return null
  const [likelihoodValue, waterValue] = await Promise.all([
    scene.likelihoodUrl
      ? sampleCog(scene.likelihoodUrl, point, signal)
      : Promise.resolve(null),
    scene.waterUrl ? sampleCog(scene.waterUrl, point, signal) : Promise.resolve(null),
  ])
  const likelihood =
    likelihoodValue === null || likelihoodValue >= 255
      ? null
      : likelihoodValue
  const water =
    waterValue === null || waterValue >= 255 ? null : waterValue
  const pixel: FloodPixel = {
    value: extent,
    likelihood,
    water,
    observed: extent === 1,
    noObservation: extent >= 255 || extent < 0,
  }
  return {
    id: scene.id,
    datetime: scene.datetime,
    bounds: scene.bounds,
    resolutionM: scene.resolutionM,
    pixel,
  }
}

async function loadRiver(
  point: InspectionPoint,
  signal: AbortSignal,
): Promise<FloodSummary['river']> {
  const key = `river:${point.latitude.toFixed(2)},${point.longitude.toFixed(2)}`
  try {
    const result = await cached({
      key,
      ttlMs: RIVER_TTL_MS,
      signal,
      load: async (requestSignal) => {
        throwIfAborted(requestSignal)
        const params = new URLSearchParams({
          latitude: point.latitude.toFixed(4),
          longitude: point.longitude.toFixed(4),
          daily:
            'river_discharge,river_discharge_mean,river_discharge_median,river_discharge_max,river_discharge_min',
          timezone: 'UTC',
          forecast_days: '7',
          past_days: '3',
        })
        const value = await fetchJson(
          `https://flood-api.open-meteo.com/v1/flood?${params}`,
          {
            signal: requestSignal,
            timeoutMs: 12_000,
            headers: { Accept: 'application/json' },
          },
        )
        const data = record(value)
        const daily = record(data.daily)
        const times = Array.isArray(daily.time) ? daily.time : []
        const pick = (key: string, index: number) => {
          const values = daily[key]
          return Array.isArray(values) ? values[index] : undefined
        }
        const days: RiverForecastDay[] = times
          .map((time, index) => ({
            date:
              typeof time === 'string'
                ? time.slice(0, 10)
                : finite(time)
                  ? new Date(time * 1000).toISOString().slice(0, 10)
                  : '',
            discharge: num(pick('river_discharge', index)),
            mean: num(pick('river_discharge_mean', index)),
            median: num(pick('river_discharge_median', index)),
            max: num(pick('river_discharge_max', index)),
            min: num(pick('river_discharge_min', index)),
          }))
          .filter((day) => /^\d{4}-\d{2}-\d{2}$/.test(day.date))
        return {
          latitude: point.latitude,
          longitude: point.longitude,
          days,
          retrievedAt: Date.now(),
          stale: false,
        }
      },
    })
    return { ...result.value, stale: result.stale }
  } catch {
    return null
  }
}

async function loadFlood(
  point: InspectionPoint,
  signal: AbortSignal,
): Promise<{ data: FloodSummary; stale: boolean; retrievedAt: number }> {
  const key = `flood:${point.latitude.toFixed(3)},${point.longitude.toFixed(3)}`
  const result = await cached({
    key,
    ttlMs: FLOOD_TTL_MS,
    signal,
    load: async (requestSignal) => {
      throwIfAborted(requestSignal)
      let scenes: GfmScene[] = []
      try {
        scenes = await searchGfmScenesAt(
          point.longitude,
          point.latitude,
          14,
        )
      } catch {
        scenes = []
      }
      let scene: FloodSceneSummary | null = null
      for (const candidate of scenes.slice(0, MAX_SCENES_SAMPLED)) {
        throwIfAborted(requestSignal)
        scene = await sampleScene(candidate, point, requestSignal)
        if (scene) break
      }
      const river = await loadRiver(point, requestSignal)
      throwIfAborted(requestSignal)
      return {
        scene,
        scenesConsidered: scenes.length,
        river,
        retrievedAt: Date.now(),
        stale: false,
      }
    },
  })
  return {
    data: { ...result.value, stale: result.stale },
    stale: result.stale,
    retrievedAt: result.retrievedAt,
  }
}

function riverRows(river: FloodSummary['river']) {
  if (!river || !river.days.length)
    return [{ label: 'River forecast', value: 'Unavailable' }]
  const today = new Date().toISOString().slice(0, 10)
  const future = river.days.filter((day) => day.date >= today).slice(0, 4)
  return future.map((day) => ({
    label: formatShortDate(Date.parse(`${day.date}T00:00:00Z`)),
    value:
      day.discharge === null
        ? 'Discharge unavailable'
        : `${formatNumber(day.discharge, 1)} m³/s`,
    detail:
      day.max === null && day.min === null
        ? 'Ensemble range not supplied'
        : `Range ${formatNumber(day.min, 1)}–${formatNumber(day.max, 1)} m³/s`,
  }))
}

function riverChart(river: FloodSummary['river']) {
  if (!river) return null
  const days = river.days.filter((day) => day.discharge !== null).slice(0, 10)
  if (!days.length) return null
  return {
    kind: 'river' as const,
    values: days.map((day) => day.discharge ?? 0),
    labels: days.map((day) => day.date.slice(5)),
    unit: 'm³/s' as const,
  }
}

export async function floodCard(
  point: InspectionPoint,
  signal: AbortSignal,
): Promise<InspectionCard> {
  const { data, stale } = await loadFlood(point, signal)
  const scene = data.scene
  const river = data.river
  const observed = scene?.pixel.observed === true
  const noObservation = !scene || scene.pixel.noObservation
  const likelihood = scene?.pixel.likelihood ?? null
  const today = new Date().toISOString().slice(0, 10)
  const riverToday =
    river?.days.find((day) => day.date === today) ??
    river?.days.find((day) => day.date >= today) ??
    river?.days.at(-1) ??
    null
  const hasData = Boolean(scene) || Boolean(river?.days.length)
  const status = !hasData ? 'unavailable' : stale ? 'stale' : 'ready'
  const observationRows = scene
    ? [
        {
          label: 'Observed flood extent',
          value: scene.pixel.noObservation
            ? 'No observation at this pixel'
            : observed
              ? 'Flood water mapped'
              : 'No flood water mapped',
        },
        {
          label: 'Ensemble likelihood',
          value:
            likelihood === null
              ? 'Unavailable'
              : `${formatNumber(likelihood, 0)}%`,
        },
        {
          label: 'Observed water mask',
          value:
            scene.pixel.water === null
              ? 'Unavailable'
              : scene.pixel.water
                ? 'Water present'
                : 'No water',
        },
        {
          label: 'Acquisition',
          value: formatUtc(scene.datetime),
        },
        {
          label: 'Sensor',
          value: 'Sentinel-1 SAR · ensemble GFM',
        },
        {
          label: 'Pixel resolution',
          value:
            scene.resolutionM === null
              ? 'Not supplied'
              : `${formatNumber(scene.resolutionM, 0)} m`,
        },
        {
          label: 'Scene',
          value: scene.id,
        },
      ]
    : [
        {
          label: 'Satellite observation',
          value: 'No GFM scene covers this point',
        },
        {
          label: 'Scenes checked',
          value: data.scenesConsidered.toLocaleString(),
        },
        {
          label: 'Coverage',
          value: 'Event-driven Sentinel-1 SAR; gaps are expected',
        },
      ]
  return {
    mode: 'flood',
    title: 'Flood observation',
    subtitle: 'Copernicus GFM satellite-derived extent',
    metrics: [
      {
        label: 'Flood extent',
        value: noObservation
          ? 'No observation'
          : observed
            ? 'Water mapped'
            : 'No water mapped',
        detail: scene
          ? formatUtc(scene.datetime)
          : 'No covering satellite scene',
        tone: observed ? 'warn' : noObservation ? 'muted' : 'good',
      },
      {
        label: 'Confidence',
        value:
          likelihood === null ? 'Unavailable' : `${formatNumber(likelihood, 0)}%`,
        detail: 'Ensemble likelihood at pixel',
      },
      {
        label: 'Observation time',
        value: scene ? formatUtc(scene.datetime) : 'Unavailable',
        detail: scene ? 'Sentinel-1 acquisition' : 'No scene in last 14 days',
      },
      {
        label: 'River discharge',
        value:
          riverToday?.discharge === null || !riverToday
            ? 'Unavailable'
            : `${formatNumber(riverToday.discharge, 1)} m³/s`,
        detail: riverToday
          ? `${formatShortDate(Date.parse(`${riverToday.date}T00:00:00Z`))} · GloFAS model`
          : 'Open-Meteo flood model unavailable',
      },
    ],
    sections: [
      {
        title: 'Satellite observation',
        rows: observationRows,
        note: scene
          ? 'GFM is a satellite-derived modelled extent. It does not measure water depth, damage or an official warning boundary.'
          : 'No GFM scene covers this coordinate. This is a coverage gap, not evidence that flooding is absent.',
      },
      {
        title: 'River forecast · model',
        rows: riverRows(river),
        note: river
          ? 'GloFAS river discharge is a coarse model forecast, not a local gauge reading or flood warning.'
          : 'River discharge model unavailable for this coordinate.',
      },
    ],
    chart: riverChart(river),
    metadata: [
      { label: 'Provider', value: 'Copernicus EMS Global Flood Monitoring' },
      { label: 'Algorithm', value: 'GFM ensemble (DLR / TUW / LIST)' },
      { label: 'Sensor', value: 'Sentinel-1 SAR' },
      {
        label: 'Scenes checked',
        value: data.scenesConsidered.toLocaleString(),
      },
      {
        label: 'Pixel resolution',
        value:
          scene?.resolutionM === null || !scene
            ? 'Not supplied'
            : `${formatNumber(scene.resolutionM, 0)} m`,
      },
      {
        label: 'River model retrieved',
        value: river ? formatUtc(river.retrievedAt) : 'Unavailable',
      },
      { label: 'Retrieved', value: formatUtc(data.retrievedAt) },
    ],
    source: {
      name: 'Copernicus GFM observed flood extent',
      attribution:
        'Copernicus Emergency Management Service — Global Flood Monitoring',
      url: 'https://global-flood.emergency.copernicus.eu/',
      observedAt: scene?.datetime ?? null,
      observedLabel: scene
        ? `Satellite acquisition ${formatUtc(scene.datetime)}`
        : 'No covering satellite acquisition',
      retrievedAt: data.retrievedAt,
      kind: 'observed',
      stale,
      limitations:
        'Satellite-derived modelled flood extent for mapped scenes only. Not surveyed inundation, water depth, or an official warning. Coverage is event-driven and incomplete.',
    },
    note: noObservation
      ? 'No flood observation is available at this pixel. Absence of an observation is not a statement that flooding is absent.'
      : observed
        ? 'Flood water is mapped at this pixel. Depth, damage and current conditions are not measured by this product.'
        : 'No flood water is mapped at this pixel in the sampled scene. This does not replace an official flood advisory.',
    status,
    error: '',
  }
}

export async function floodSupplement(
  point: InspectionPoint,
  signal: AbortSignal,
): Promise<{ summary: string; status: 'ready' | 'stale' | 'unavailable' | 'error' }> {
  try {
    const { data, stale } = await loadFlood(point, signal)
    if (!data.scene && !data.river?.days.length)
      return { summary: 'No flood observation or river model', status: 'unavailable' }
    if (data.scene?.pixel.observed)
      return {
        summary: `Flood water mapped · ${formatUtc(data.scene.datetime)}`,
        status: stale ? 'stale' : 'ready',
      }
    if (data.scene)
      return {
        summary: `No flood water mapped · ${formatUtc(data.scene.datetime)}`,
        status: stale ? 'stale' : 'ready',
      }
    return { summary: 'River model available; no satellite scene', status: stale ? 'stale' : 'ready' }
  } catch {
    return { summary: 'Flood data unavailable', status: 'error' }
  }
}

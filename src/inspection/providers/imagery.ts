import { providers } from '../../data/providers'
import { cached, throwIfAborted } from '../cache'
import { formatUtc } from '../geo'
import type { InspectionCard, InspectionPoint, OsmSummary } from '../types'
import { loadOsm } from './osm'
import { loadWeather } from './weather'

const OSM_TTL_MS = 24 * 60 * 60_000

/** The VIIRS daily true-color bucket used by the map layer (24 h lag). */
function viirsObservationDate(now = Date.now()): number {
  return Math.floor((now - 24 * 60 * 60_000) / (24 * 60 * 60_000)) *
    (24 * 60 * 60_000)
}

async function landCover(
  point: InspectionPoint,
  signal: AbortSignal,
): Promise<{ data: OsmSummary | null; error: string }> {
  try {
    const result = await cached({
      key: `imagery-landcover:${point.latitude.toFixed(3)},${point.longitude.toFixed(3)}`,
      ttlMs: OSM_TTL_MS,
      signal,
      load: (requestSignal) =>
        loadOsm(point, requestSignal, 180).then((value) => value.data),
    })
    return { data: result.value, error: '' }
  } catch {
    return { data: null, error: 'OpenStreetMap local features unavailable' }
  }
}

function landUseLabel(osm: OsmSummary | null): string {
  if (!osm) return 'Unavailable'
  if (!osm.landUse.length) return 'Not mapped nearby'
  return [...new Set(osm.landUse.map((entry) => entry.type))]
    .slice(0, 3)
    .join(', ')
}

function landCoverRows(osm: OsmSummary | null): { label: string; value: string }[] {
  if (!osm)
    return [
      { label: 'Land use', value: 'Unavailable' },
      { label: 'Buildings', value: 'Unavailable' },
      { label: 'Nearby facilities', value: 'Unavailable' },
    ]
  return [
    {
      label: 'Land use',
      value: osm.landUse.length
        ? osm.landUse
            .slice(0, 3)
            .map((entry) => entry.name ?? entry.type)
            .join(', ')
        : 'Not mapped within 180 m',
    },
    {
      label: 'Buildings',
      value:
        osm.buildingCount > 0
          ? `${osm.buildingCount.toLocaleString()} mapped`
          : 'None mapped within 180 m',
    },
    {
      label: 'Nearby facilities',
      value:
        osm.facilityCount > 0
          ? osm.facilities
              .slice(0, 3)
              .map((facility) => facility.name)
              .join(', ')
          : 'None mapped within 180 m',
    },
  ]
}

export async function satelliteCard(
  point: InspectionPoint,
  signal: AbortSignal,
): Promise<InspectionCard> {
  throwIfAborted(signal)
  const source = providers.satellite
  const [cover, weather] = await Promise.all([
    landCover(point, signal),
    loadWeather(point, signal).catch(() => null),
  ])
  const osm = cover.data
  const cloudCover = weather?.data.cloudCover ?? null
  return {
    mode: 'satellite',
    title: 'Satellite imagery',
    subtitle: 'Sentinel-2 cloudless annual mosaic',
    metrics: [
      {
        label: 'Native resolution',
        value: '10 m',
        detail: 'Sentinel-2 multispectral bands',
        tone: 'accent',
      },
      {
        label: 'Acquisition',
        value: '2024 mosaic',
        detail: 'Per-pixel dates vary; not exposed',
      },
      {
        label: 'Land cover',
        value: landUseLabel(osm),
        detail: osm ? 'OSM reference within 180 m' : 'OSM query unavailable',
      },
      {
        label: 'Cloud cover now',
        value:
          cloudCover === null
            ? 'Unavailable'
            : `${Math.round(cloudCover)}% model`,
        detail: 'Open-Meteo model, not this image',
        tone: 'muted',
      },
    ],
    sections: [
      {
        title: 'Imagery product',
        rows: [
          { label: 'Provider', value: source.organization },
          { label: 'Product', value: 'Sentinel-2 cloudless 2024' },
          { label: 'Composition', value: 'Annual cloud-free mosaic' },
          { label: 'Native resolution', value: '10 m Sentinel-2 bands' },
          { label: 'Acquisition', value: '2024; per-pixel dates not exposed' },
          {
            label: 'Displayed coverage',
            value: 'Global Web Mercator mosaic',
          },
        ],
        note: 'This is a cloud-free annual composite, not current imagery or a live observation.',
      },
      {
        title: 'Land cover · OpenStreetMap',
        rows: landCoverRows(osm),
        note: osm
          ? `${osm.attribution} · ${osm.licence}. Reference mapping, not a land-cover classification of this image.`
          : `${cover.error}. Land cover is not inferred from image colours.`,
      },
    ],
    chart: null,
    metadata: [
      { label: 'Provider', value: source.organization },
      { label: 'Source', value: source.name },
      { label: 'Attribution', value: source.attribution },
      { label: 'Licence', value: source.license },
      {
        label: 'OSM retrieved',
        value: osm ? formatUtc(osm.retrievedAt) : 'Unavailable',
      },
      {
        label: 'Weather model retrieved',
        value: weather ? formatUtc(weather.retrievedAt) : 'Unavailable',
      },
    ],
    source: {
      name: source.name,
      attribution: source.attribution,
      url: source.sourceUrl,
      observedAt: null,
      observedLabel: '2024 annual mosaic; per-pixel acquisition dates not supplied',
      retrievedAt: Date.now(),
      kind: 'observed',
      stale: false,
      limitations: source.limitation,
    },
    note: 'Land cover and facilities are OpenStreetMap reference data, not measurements from this image. Missing OSM data does not mean no features exist.',
    status: 'ready',
    error: '',
  }
}

export async function cloudsCard(
  point: InspectionPoint,
  signal: AbortSignal,
): Promise<InspectionCard> {
  throwIfAborted(signal)
  const source = providers.viirsN20
  const observedAt = viirsObservationDate()
  const weather = await loadWeather(point, signal).catch(() => null)
  const data = weather?.data ?? null
  const cloudCover = data?.cloudCover ?? null
  return {
    mode: 'clouds',
    title: 'Satellite clouds',
    subtitle: 'VIIRS true-colour daily composite',
    metrics: [
      {
        label: 'Observation',
        value: new Date(observedAt).toISOString().slice(0, 10),
        detail: 'Daily composite date',
        tone: 'accent',
      },
      {
        label: 'Instrument',
        value: 'VIIRS · NOAA-20',
        detail: 'True-colour reflectance',
      },
      {
        label: 'Resolution',
        value: '≈375 m',
        detail: 'At nadir; resampled for display',
      },
      {
        label: 'Cloud cover',
        value:
          cloudCover === null
            ? 'Unavailable'
            : `${Math.round(cloudCover)}% model`,
        detail: data ? 'Open-Meteo model, not this image' : 'Weather unavailable',
        tone: 'muted',
      },
    ],
    sections: [
      {
        title: 'Cloud observation',
        rows: [
          { label: 'Product', value: 'VIIRS Corrected Reflectance True Color' },
          { label: 'Instrument', value: 'NOAA-20 VIIRS' },
          {
            label: 'Observation date',
            value: formatUtc(observedAt).slice(0, 10),
          },
          { label: 'Native resolution', value: '≈375 m at nadir' },
          {
            label: 'Coverage',
            value: 'Daylit areas; polar night shows the basemap',
          },
          {
            label: 'Cloud properties',
            value: 'Not measured by this product',
          },
        ],
        note: 'True-colour imagery shows clouds but does not supply cloud-top height, phase, optical depth or precipitation.',
      },
      {
        title: 'Atmosphere · model',
        rows: [
          {
            label: 'Temperature',
            value:
              data?.temperatureC === null || !data
                ? 'Unavailable'
                : `${data.temperatureC.toFixed(1)}°C`,
          },
          {
            label: 'Humidity',
            value:
              data?.humidity === null || !data
                ? 'Unavailable'
                : `${Math.round(data.humidity)}%`,
          },
          {
            label: 'Pressure',
            value:
              data?.pressureHpa === null || !data
                ? 'Unavailable'
                : `${Math.round(data.pressureHpa)} hPa`,
          },
          {
            label: 'Cloud layers',
            value:
              data?.cloudLow === null || !data
                ? 'Unavailable'
                : `Low ${Math.round(data.cloudLow)}% · mid ${Math.round(data.cloudMid ?? 0)}% · high ${Math.round(data.cloudHigh ?? 0)}%`,
          },
          {
            label: 'Visibility',
            value:
              data?.visibilityM === null || !data
                ? 'Unavailable'
                : `${(data.visibilityM / 1000).toFixed(1)} km`,
          },
        ],
        note: 'Atmosphere values are numerical model output, not cloud observations from the image.',
      },
    ],
    chart: null,
    metadata: [
      { label: 'Provider', value: source.organization },
      { label: 'Source', value: source.name },
      { label: 'Attribution', value: source.attribution },
      { label: 'Licence', value: source.license },
      { label: 'Observation date', value: formatUtc(observedAt) },
      {
        label: 'Weather model retrieved',
        value: weather ? formatUtc(weather.retrievedAt) : 'Unavailable',
      },
    ],
    source: {
      name: source.name,
      attribution: source.attribution,
      url: source.sourceUrl,
      observedAt,
      observedLabel: `Daily composite ${new Date(observedAt).toISOString().slice(0, 10)}`,
      retrievedAt: Date.now(),
      kind: 'observed',
      stale: false,
      limitations: source.limitation,
    },
    note: 'Cloud cover is model output. Cloud height and rainfall are never inferred from image colours.',
    status: 'ready',
    error: '',
  }
}

export async function imagerySupplement(
  point: InspectionPoint,
  mode: 'satellite' | 'clouds',
  signal: AbortSignal,
): Promise<{ summary: string; status: 'ready' | 'error' }> {
  try {
    if (mode === 'satellite') {
      const card = await satelliteCard(point, signal)
      return { summary: `${card.subtitle} · 2024`, status: 'ready' }
    }
    const date = new Date(viirsObservationDate()).toISOString().slice(0, 10)
    return { summary: `VIIRS true colour · ${date}`, status: 'ready' }
  } catch {
    return { summary: 'Satellite imagery unavailable', status: 'error' }
  }
}

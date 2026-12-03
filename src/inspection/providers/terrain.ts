import { cached, fetchJson, throwIfAborted } from '../cache'
import { compass, formatNumber, haversineKm } from '../geo'
import type { InspectionCard, InspectionPoint, TerrainSummary } from '../types'

const TTL_MS = 60 * 60_000
const CROSS_DEG = 0.005
const PROFILE_STEP_DEG = 0.01
const PROFILE_POINTS = 9

interface SamplePoint {
  longitude: number
  latitude: number
}

const finite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value)

function crossPoints(point: InspectionPoint): SamplePoint[] {
  return [
    point,
    { latitude: point.latitude + CROSS_DEG, longitude: point.longitude },
    { latitude: point.latitude - CROSS_DEG, longitude: point.longitude },
    { latitude: point.latitude, longitude: point.longitude + CROSS_DEG },
    { latitude: point.latitude, longitude: point.longitude - CROSS_DEG },
  ]
}

function profilePoints(point: InspectionPoint): SamplePoint[] {
  return Array.from({ length: PROFILE_POINTS }, (_, index) => ({
    latitude:
      point.latitude + (index - (PROFILE_POINTS - 1) / 2) * PROFILE_STEP_DEG,
    longitude: point.longitude,
  }))
}

async function sampleCesium(
  points: SamplePoint[],
): Promise<{ heights: number[]; provider: string } | null> {
  try {
    const [C, viewerModule] = await Promise.all([
      import('cesium'),
      import('../../cesium/viewer'),
    ])
    const viewer = viewerModule.getViewer()
    if (!viewer || viewer.isDestroyed()) return null
    const provider = viewer.terrainProvider
    if (!provider || provider instanceof C.EllipsoidTerrainProvider) return null
    const cartographics = points.map((point) =>
      C.Cartographic.fromDegrees(point.longitude, point.latitude),
    )
    const sampled = await C.sampleTerrainMostDetailed(provider, cartographics)
    const heights = sampled.map((sample) => sample.height)
    if (!heights.every((height) => Number.isFinite(height))) return null
    return {
      heights,
      provider:
        provider.constructor?.name?.includes('ArcGIS')
          ? 'Esri WorldElevation3D via Cesium terrain'
          : 'Cesium terrain provider',
    }
  } catch {
    return null
  }
}

async function sampleOpenMeteo(
  points: SamplePoint[],
  signal: AbortSignal,
): Promise<{ heights: number[]; provider: string }> {
  throwIfAborted(signal)
  const params = new URLSearchParams({
    latitude: points.map((point) => point.latitude.toFixed(5)).join(','),
    longitude: points.map((point) => point.longitude.toFixed(5)).join(','),
  })
  const value = await fetchJson(
    `https://api.open-meteo.com/v1/elevation?${params}`,
    { signal, timeoutMs: 12_000, headers: { Accept: 'application/json' } },
  )
  const data =
    value && typeof value === 'object'
      ? (value as Record<string, unknown>)
      : {}
  const list = Array.isArray(data.elevation)
    ? data.elevation
    : [data.elevation]
  const heights = list.map((height) => (finite(height) ? height : NaN))
  if (heights.length !== points.length || !heights.every(Number.isFinite))
    throw new Error('Elevation service returned incomplete samples')
  return { heights, provider: 'Open-Meteo elevation model (~90 m)' }
}

async function sample(
  points: SamplePoint[],
  signal: AbortSignal,
): Promise<{ heights: number[]; provider: string }> {
  const cesium = await sampleCesium(points)
  if (cesium) return cesium
  return sampleOpenMeteo(points, signal)
}

async function loadTerrain(
  point: InspectionPoint,
  signal: AbortSignal,
): Promise<{ data: TerrainSummary; stale: boolean; retrievedAt: number }> {
  const key = `terrain:${point.latitude.toFixed(4)},${point.longitude.toFixed(4)}`
  const result = await cached({
    key,
    ttlMs: TTL_MS,
    signal,
    load: async (requestSignal) => {
      throwIfAborted(requestSignal)
      const [cross, profile] = await Promise.all([
        sample(crossPoints(point), requestSignal),
        sample(profilePoints(point), requestSignal),
      ])
      throwIfAborted(requestSignal)
      const [center, north, south, east, west] = cross.heights
      const cosLat = Math.max(0.2, Math.cos((point.latitude * Math.PI) / 180))
      const legM = CROSS_DEG * 111_320
      const legEwM = CROSS_DEG * 111_320 * cosLat
      const dzdx = (east - west) / (2 * legEwM)
      const dzdy = (north - south) / (2 * legM)
      const gradient = Math.hypot(dzdx, dzdy)
      const slopeDeg = (Math.atan(gradient) * 180) / Math.PI
      let aspectDeg: number | null = null
      if (gradient > 1e-9) {
        const down = (Math.atan2(-dzdx, -dzdy) * 180) / Math.PI
        aspectDeg = ((down % 360) + 360) % 360
      }
      const samples = profilePoints(point).map((samplePoint, index) => ({
        longitude: samplePoint.longitude,
        latitude: samplePoint.latitude,
        height: profile.heights[index],
      }))
      const first = samples[0]
      const last = samples[samples.length - 1]
      const profileLengthKm = haversineKm(first, last)
      const elevations = samples.map((samplePoint) => samplePoint.height)
      return {
        elevationM: center,
        slopeDeg,
        aspectDeg,
        aspectLabel: aspectDeg === null ? 'Flat / no aspect' : compass(aspectDeg),
        profile: samples,
        profileStartLabel: 'South',
        profileEndLabel: 'North',
        profileLengthKm,
        sampleSpacingM:
          samples.length > 1
            ? (profileLengthKm * 1000) / (samples.length - 1)
            : 0,
        minProfileM: Math.min(...elevations),
        maxProfileM: Math.max(...elevations),
        provider: cross.provider === profile.provider
          ? cross.provider
          : `${cross.provider}; profile ${profile.provider}`,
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

export async function terrainCard(
  point: InspectionPoint,
  signal: AbortSignal,
): Promise<InspectionCard> {
  const { data, stale } = await loadTerrain(point, signal)
  const relief = data.maxProfileM - data.minProfileM
  return {
    mode: 'terrain',
    title: 'Terrain & elevation',
    subtitle: data.provider,
    metrics: [
      {
        label: 'Elevation',
        value: `${formatNumber(data.elevationM, 0)} m`,
        detail: 'At inspected coordinate',
        tone: 'accent',
      },
      {
        label: 'Slope',
        value: `${formatNumber(data.slopeDeg, 1)}°`,
        detail:
          data.slopeDeg < 2
            ? 'Nearly flat'
            : data.slopeDeg > 25
              ? 'Steep terrain'
              : 'Moderate terrain',
      },
      {
        label: 'Aspect',
        value: data.aspectDeg === null ? 'None' : data.aspectLabel,
        detail:
          data.aspectDeg === null
            ? 'No meaningful downslope direction'
            : `Downslope ${formatNumber(data.aspectDeg, 0)}°`,
      },
      {
        label: 'Profile relief',
        value: `${formatNumber(relief, 0)} m`,
        detail: `${formatNumber(data.profileLengthKm, 1)} km south–north`,
      },
    ],
    sections: [
      {
        title: 'Terrain sample',
        rows: [
          {
            label: 'Elevation',
            value: `${formatNumber(data.elevationM, 0)} m`,
          },
          {
            label: 'Slope',
            value: `${formatNumber(data.slopeDeg, 1)}° (${formatNumber(Math.tan((data.slopeDeg * Math.PI) / 180) * 100, 1)}%)`,
          },
          {
            label: 'Aspect',
            value:
              data.aspectDeg === null
                ? 'Flat / no aspect'
                : `${data.aspectLabel} (${formatNumber(data.aspectDeg, 0)}°)`,
          },
          {
            label: 'Sample spacing',
            value: `${formatNumber(data.sampleSpacingM, 0)} m`,
          },
        ],
        note: 'Slope and aspect are derived from a five-point cross sample, not a surveyed gradient.',
      },
      {
        title: 'Elevation profile',
        rows: [
          {
            label: 'Transect',
            value: `${formatNumber(data.profileLengthKm, 1)} km south–north`,
          },
          {
            label: 'Minimum',
            value: `${formatNumber(data.minProfileM, 0)} m`,
          },
          {
            label: 'Maximum',
            value: `${formatNumber(data.maxProfileM, 0)} m`,
          },
          {
            label: 'Relief',
            value: `${formatNumber(relief, 0)} m`,
          },
        ],
        note: 'Profile samples follow a north–south line through the inspected point.',
      },
    ],
    chart: {
      kind: 'elevation',
      values: data.profile.map((samplePoint) => samplePoint.height),
      unit: 'm',
      startLabel: data.profileStartLabel,
      endLabel: data.profileEndLabel,
      min: data.minProfileM,
      max: data.maxProfileM,
    },
    metadata: [
      { label: 'Provider', value: data.provider },
      { label: 'Sample count', value: `${data.profile.length + 5}` },
      { label: 'Cross leg', value: '≈550 m' },
      { label: 'Profile step', value: `${formatNumber(data.sampleSpacingM, 0)} m` },
      { label: 'Retrieved', value: new Date(data.retrievedAt).toISOString() },
    ],
    source: {
      name: 'Elevation / terrain model',
      attribution:
        data.provider.includes('Esri')
          ? 'Esri WorldElevation3D'
          : 'Open-Meteo elevation (Copernicus DEM derived)',
      url: data.provider.includes('Esri')
        ? 'https://elevation3d.arcgis.com/arcgis/rest/services/WorldElevation3D/Terrain3D/ImageServer'
        : 'https://open-meteo.com/en/docs/elevation-api',
      observedAt: null,
      observedLabel: 'Elevation model; source observation date not supplied',
      retrievedAt: data.retrievedAt,
      kind: 'model',
      stale,
      limitations:
        'Digital elevation model sampled at coarse spacing. Not a surveyed elevation, slope-stability assessment or landslide forecast.',
    },
    note: 'Elevation values are model samples. Steep terrain does not by itself indicate a landslide or flood hazard.',
    status: stale ? 'stale' : 'ready',
    error: '',
  }
}

export async function terrainSupplement(
  point: InspectionPoint,
  signal: AbortSignal,
): Promise<{ summary: string; status: 'ready' | 'stale' | 'error' }> {
  try {
    const { data, stale } = await loadTerrain(point, signal)
    return {
      summary: `${formatNumber(data.elevationM, 0)} m · slope ${formatNumber(data.slopeDeg, 1)}° · ${data.aspectLabel}`,
      status: stale ? 'stale' : 'ready',
    }
  } catch {
    return { summary: 'Terrain sampling unavailable', status: 'error' }
  }
}

import * as C from 'cesium'
import { providers } from '../data/providers'
import {
  useWeatherStore,
  weatherLayers,
  type WeatherLayer,
} from '../store/weatherStore'
import { useMapStore } from '../store/mapStore'
import {
  applyImageryTone,
  CLOUD_TONE,
  fadeImageryLayer,
  guardImageryProvider,
  smoothstep,
} from './imagery'

/**
 * NASA GIBS daily imagery and EUMETSAT three-hourly geostationary mosaics.
 * EUMETSAT timestamps come from the service's advertised latest snapshot.
 * These are periodic observations, not continuous live video.
 *
 * Layers are kept alive once created and toggled via `show` — destroying and
 * recreating an imagery layer discards its tile pyramid and freezes the map
 * while every visible tile is re-requested.
 */

interface WeatherSource {
  provider: keyof typeof providers
}

interface WeatherSpec {
  sources: WeatherSource[]
  alpha: number
  refreshMs: number
  lagMs: number
  maximumLevel: number
}

const SPECS: Record<WeatherLayer, WeatherSpec> = {
  clouds: {
    sources: [{ provider: 'viirsN20' }],
    alpha: 0.6,
    refreshMs: 24 * 60 * 60_000,
    lagMs: 24 * 60 * 60_000,
    maximumLevel: 9,
  },
  thermal: {
    sources: [{ provider: 'thermal' }],
    alpha: 0.5,
    refreshMs: 24 * 60 * 60_000,
    lagMs: 24 * 60 * 60_000,
    maximumLevel: 9,
  },
  precipitation: {
    sources: [{ provider: 'imerg' }],
    alpha: 0.7,
    refreshMs: 24 * 60 * 60_000,
    lagMs: 36 * 60 * 60_000,
    maximumLevel: 6,
  },
}

function bucketTime(id: WeatherLayer, now: number): number {
  const spec = SPECS[id]
  return Math.floor((now - spec.lagMs) / spec.refreshMs) * spec.refreshMs
}

function tileUrl(id: WeatherLayer, sourceIndex: number, now: number): string {
  const spec = SPECS[id]
  const provider = providers[spec.sources[sourceIndex].provider]
  const time =
    new Date(bucketTime(id, now)).toISOString().slice(0, 19) + 'Z'
  return provider.url.replace('{time}', time)
}

function solarDeclinationDeg(bucket: number): number {
  const date = new Date(bucket)
  const dayOfYear = Math.floor(
    (bucket - Date.UTC(date.getUTCFullYear(), 0, 0)) / 86_400_000,
  )
  return 23.44 * Math.sin(((2 * Math.PI) / 365) * (dayOfYear - 81))
}

/** Observation date of the current VIIRS daily composite bucket. */
export function viirsCompositeDate(now = Date.now()): Date {
  return new Date(bucketTime('clouds', now))
}

const POLAR_MARGIN_DEG = 2
const CLOUD_FADE_DEG = 5

interface PolarLimit {
  /** Latitude of the astronomical terminator. */
  boundary: number
  /** Equatorward limit used to discard noisy JPEG edge pixels. */
  limit: number
  northernNight: boolean
}

/**
 * GIBS daily true-color has no alpha channel and fills the polar-night cap
 * with opaque JPEG pixels. The cap is bounded by the Sun's declination, so
 * fade it out over a few degrees instead of cutting the layer with a hard
 * rectangle. The permanent Blue Marble basemap remains visible underneath.
 */
function polarLimit(now: number): PolarLimit | null {
  const spec = SPECS.clouds
  const bucket =
    Math.floor((now - spec.lagMs) / spec.refreshMs) * spec.refreshMs
  const declinationDeg = solarDeclinationDeg(bucket)
  const boundary = 90 - Math.abs(declinationDeg)
  if (boundary > 87) return null
  return {
    boundary,
    limit: boundary - POLAR_MARGIN_DEG,
    northernNight: declinationDeg < 0,
  }
}

/** Smooth per-row alpha for the day/night terminator in the cloud layer. */
function cloudPolarAlpha(latitude: number, now: number): number {
  const polar = polarLimit(now)
  if (!polar) return 1
  if (polar.northernNight) {
    const start = polar.limit - CLOUD_FADE_DEG
    if (latitude <= start) return 1
    if (latitude >= polar.limit + CLOUD_FADE_DEG) return 0
    return (
      1 -
      smoothstep((latitude - start) / (CLOUD_FADE_DEG * 2))
    )
  }
  const start = -polar.limit + CLOUD_FADE_DEG
  if (latitude >= start) return 1
  if (latitude <= -polar.limit - CLOUD_FADE_DEG) return 0
  return 1 - smoothstep((start - latitude) / (CLOUD_FADE_DEG * 2))
}

/** Only run the expensive per-row pass for tiles that cross the fade band. */
function cloudPolarTile(north: number, south: number, now: number): boolean {
  const polar = polarLimit(now)
  if (!polar) return false
  return polar.northernNight
    ? north > polar.limit - CLOUD_FADE_DEG
    : south < -polar.limit + CLOUD_FADE_DEG
}

/**
 * True when the cartographic position sits in the polar-night cap where the
 * VIIRS daily composite has no observation — the same region faded by
 * cloudPolarAlpha.
 */
export function viirsObservationGap(
  cartographic: C.Cartographic,
  now = Date.now(),
): boolean {
  const polar = polarLimit(now)
  if (!polar) return false
  const latitude = C.Math.toDegrees(cartographic.latitude)
  return polar.northernNight
    ? latitude > polar.limit
    : latitude < -polar.limit
}

interface LayerEntry {
  layer: C.ImageryLayer
  url: string
}

export function attachWeather(viewer: C.Viewer): () => void {
  const layers = new Map<WeatherLayer, LayerEntry[]>()
  let disposed = false

  function ensureLayers(id: WeatherLayer, now: number): LayerEntry[] {
    const spec = SPECS[id]
    const entries = layers.get(id) ?? []
    // Drop surplus sources if the spec ever shrinks.
    while (entries.length > spec.sources.length) {
      const extra = entries.pop()
      if (extra) viewer.imageryLayers.remove(extra.layer, true)
    }
    for (let i = 0; i < spec.sources.length; i++) {
      const source = spec.sources[i]
      const url = tileUrl(id, i, now)
      const existing = entries[i]
      if (existing && existing.url === url) continue
      if (existing) viewer.imageryLayers.remove(existing.layer, true)
      const provider = providers[source.provider]
      const imagery = guardImageryProvider(
        new C.UrlTemplateImageryProvider({
          url,
          credit: `${provider.attribution} — composite ${new Date(
            bucketTime(id, now),
          )
            .toISOString()
            .slice(0, 10)}`,
          maximumLevel: spec.maximumLevel,
          // JPEG has no alpha, but the guard creates transparent no-data tiles
          // and fades rows, so the texture must keep its alpha channel.
          hasAlphaChannel: true,
        }),
        {
          transparentOnError: true,
          noDataAlpha: id === 'clouds',
          // Black no-data only exists in the polar-night cap; skip the
          // per-pixel pass everywhere else so tiles render as plain images.
          shouldProcessNoData:
            id === 'clouds'
              ? (north, south) => cloudPolarTile(north, south, now)
              : undefined,
          latitudeAlpha:
            id === 'clouds'
              ? (latitude) => cloudPolarAlpha(latitude, now)
              : undefined,
          shouldProcessLatitude:
            id === 'clouds'
              ? (north, south) => cloudPolarTile(north, south, now)
              : undefined,
        },
      )
      const layer = new C.ImageryLayer(imagery, {
        show: false,
        alpha: 0,
        minificationFilter: C.TextureMinificationFilter.LINEAR,
        magnificationFilter: C.TextureMagnificationFilter.LINEAR,
        maximumAnisotropy: 8,
      })
      if (id === 'clouds') applyImageryTone(layer, CLOUD_TONE)
      viewer.imageryLayers.add(layer)
      entries[i] = { layer, url }
    }
    layers.set(id, entries)
    return entries
  }

  function sync() {
    if (disposed || viewer.isDestroyed()) return
    const wanted = useWeatherStore.getState().layers
    const baseImagery = useMapStore.getState().imagery
    const now = Date.now()
    for (const id of weatherLayers) {
      const entries = layers.get(id)
      const show = wanted[id] || baseImagery === id
      if (!show) {
        // Hide in place: keeps the tile cache so re-enabling is instant.
        if (entries)
          for (const entry of entries)
            fadeImageryLayer(viewer, entry.layer, 0, false, 240)
        continue
      }
      // Keep roads/coasts readable when inspecting countries and cities.
      const alpha = SPECS[id].alpha *
        (0.5 + 0.5 * smoothstep((viewer.camera.positionCartographic.height - 1e6) / 5e6))
      for (const entry of ensureLayers(id, now))
        fadeImageryLayer(viewer, entry.layer, alpha, true, 320)
    }
    viewer.scene.requestRender()
  }

  const stopStore = useWeatherStore.subscribe(sync)
  const stopMove = viewer.camera.moveEnd.addEventListener(sync)
  const stopMap = useMapStore.subscribe((state, previous) => {
    if (state.imagery !== previous.imagery) sync()
  })
  const timer = setInterval(sync, 60_000)
  sync()
  return () => {
    disposed = true
    stopStore()
    stopMove()
    stopMap()
    clearInterval(timer)
    if (!viewer.isDestroyed())
      for (const entries of layers.values())
        for (const entry of entries)
          viewer.imageryLayers.remove(entry.layer, true)
    layers.clear()
  }
}

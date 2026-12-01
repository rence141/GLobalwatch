import * as C from 'cesium'
import { providers } from '../data/providers'
import {
  useWeatherStore,
  weatherLayers,
  type WeatherLayer,
} from '../store/weatherStore'
import { useMapStore } from '../store/mapStore'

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
    alpha: 0.55,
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

/**
 * GIBS daily true-color fills the polar-night cap with opaque JPEG pixels
 * instead of omitting tiles — there is no alpha channel, and JPEG ringing
 * leaves a noisy band at the coverage edge. Polar night is bounded by a
 * circle of latitude set by the Sun's declination, so clip the layer
 * rectangle just equatorward of that boundary: deterministic, keeps real
 * twilight imagery, and lets the basemap show where no observation exists.
 */
function polarNightRectangle(now: number): C.Rectangle | undefined {
  const spec = SPECS.clouds
  const bucket =
    Math.floor((now - spec.lagMs) / spec.refreshMs) * spec.refreshMs
  const declinationDeg = solarDeclinationDeg(bucket)
  const boundary = 90 - Math.abs(declinationDeg)
  if (boundary > 87) return undefined
  // Degrees equatorward of the terminator, absorbs edge noise.
  return declinationDeg < 0
    ? C.Rectangle.fromDegrees(-180, -90, 180, boundary - POLAR_MARGIN_DEG)
    : C.Rectangle.fromDegrees(
        -180,
        -boundary + POLAR_MARGIN_DEG,
        180,
        90,
      )
}

/**
 * True when the cartographic position sits in the polar-night cap where the
 * VIIRS daily composite has no observation — the same region clipped by
 * polarNightRectangle.
 */
export function viirsObservationGap(
  cartographic: C.Cartographic,
  now = Date.now(),
): boolean {
  const spec = SPECS.clouds
  const bucket =
    Math.floor((now - spec.lagMs) / spec.refreshMs) * spec.refreshMs
  const declinationDeg = solarDeclinationDeg(bucket)
  const boundary = 90 - Math.abs(declinationDeg)
  if (boundary > 87) return false
  const latitude = C.Math.toDegrees(cartographic.latitude)
  const limit = boundary - POLAR_MARGIN_DEG
  return declinationDeg < 0 ? latitude > limit : latitude < -limit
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
      const imagery = new C.UrlTemplateImageryProvider({
        url,
        credit: `${provider.attribution} — composite ${new Date(
          bucketTime(id, now),
        )
          .toISOString()
          .slice(0, 10)}`,
        maximumLevel: spec.maximumLevel,
      })
      const polarClip = id === 'clouds' ? polarNightRectangle(now) : undefined
      const layer = new C.ImageryLayer(imagery, { rectangle: polarClip })
      viewer.imageryLayers.add(layer)
      layer.alpha = spec.alpha
      if (id === 'clouds') {
        // Safety net for any residual pure-black no-data pixels.
        layer.colorToAlpha = C.Color.BLACK
        layer.colorToAlphaThreshold = 0.01
      }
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
        if (entries) for (const entry of entries) entry.layer.show = false
        continue
      }
      for (const entry of ensureLayers(id, now)) {
        entry.layer.show = true
        // Keep roads/coasts readable when inspecting countries and cities.
        entry.layer.alpha = SPECS[id].alpha * (viewer.camera.positionCartographic.height < 6e6 ? 0.5 : 1)
      }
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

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
  wmsLayer?: string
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
  himawari: {
    sources: [{ provider: 'globalInfrared', wmsLayer: 'mumi:worldcloudmap_ir108' }],
    alpha: 0.55,
    refreshMs: 10 * 60_000,
    lagMs: 75 * 60_000,
    maximumLevel: 6,
  },
  precipitation: {
    sources: [{ provider: 'imerg' }],
    alpha: 0.7,
    refreshMs: 24 * 60 * 60_000,
    lagMs: 36 * 60 * 60_000,
    maximumLevel: 6,
  },
  airmass: {
    sources: [{ provider: 'globalAirmass', wmsLayer: 'mumi:wideareacoverage_rgb_airmass' }],
    alpha: 0.55,
    refreshMs: 10 * 60_000,
    lagMs: 75 * 60_000,
    maximumLevel: 6,
  },
}

function tileUrl(id: WeatherLayer, sourceIndex: number, now: number): string {
  const spec = SPECS[id]
  const provider = providers[spec.sources[sourceIndex].provider]
  const bucket =
    Math.floor((now - spec.lagMs) / spec.refreshMs) * spec.refreshMs
  const time = new Date(bucket).toISOString().slice(0, 19) + 'Z'
  return provider.url.replace('{time}', time)
}

interface LayerEntry {
  layer: C.ImageryLayer
  url: string
}

export function attachWeather(viewer: C.Viewer): () => void {
  const layers = new Map<WeatherLayer, LayerEntry[]>()
  const mosaicTimes = new Map<string, string>()
  let metadataPending = false
  let metadataCheckedAt = 0
  let disposed = false

  function refreshMosaicTimes() {
    if (metadataPending || Date.now() - metadataCheckedAt < 10 * 60_000) return
    metadataPending = true
    metadataCheckedAt = Date.now()
    void fetch(`${providers.globalInfrared.url}?service=WMS&request=GetCapabilities`, {
      signal: AbortSignal.timeout(15_000),
    }).then(async (response) => {
      if (!response.ok) throw new Error('Mosaic metadata unavailable')
      const xml = new DOMParser().parseFromString(await response.text(), 'application/xml')
      if (disposed || viewer.isDestroyed()) return
      for (const layer of Array.from(xml.getElementsByTagName('Layer'))) {
        const children = Array.from(layer.children)
        const name = children.find((child) => child.localName === 'Name')?.textContent
        const time = children.find((child) => child.localName === 'Dimension' && child.getAttribute('name') === 'time')?.getAttribute('default')
        if (name && time && Number.isFinite(Date.parse(time))) mosaicTimes.set(name, time)
      }
      sync()
    }).catch(() => {
      // Keep the previous observed snapshot or the basemap; never invent coverage.
    }).finally(() => { metadataPending = false })
  }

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
      const snapshot = source.wmsLayer ? mosaicTimes.get(source.wmsLayer) : undefined
      if (source.wmsLayer && !snapshot) continue
      const url = source.wmsLayer
        ? `${providers[source.provider].url}#${source.wmsLayer}/${snapshot}`
        : tileUrl(id, i, now)
      const existing = entries[i]
      if (existing && existing.url === url) continue
      if (existing) viewer.imageryLayers.remove(existing.layer, true)
      const provider = providers[source.provider]
      const imagery = source.wmsLayer
        ? new C.WebMapServiceImageryProvider({
            url: provider.url,
            layers: source.wmsLayer,
            parameters: { format: 'image/png', transparent: true, time: snapshot },
            tilingScheme: new C.GeographicTilingScheme(),
            credit: `${provider.attribution} — snapshot ${snapshot}`,
            maximumLevel: spec.maximumLevel,
            enablePickFeatures: false,
          })
        : new C.UrlTemplateImageryProvider({
        url,
        credit: provider.attribution,
        maximumLevel: spec.maximumLevel,
      })
      const layer = viewer.imageryLayers.addImageryProvider(imagery)
      layer.alpha = spec.alpha
      if (id === 'clouds') {
        // GIBS true-color JPEGs encode missing/night observations as black,
        // rather than alpha. Do not paint those gaps over the basemap.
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
      if (SPECS[id].sources.some((source) => source.wmsLayer)) refreshMosaicTimes()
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

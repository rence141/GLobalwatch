import { providers } from './providers'
import type { WeatherLayer } from '../store/weatherStore'
import type { GfmScene } from './gfm'

/**
 * Live preview thumbnails for the basemap picker. Each option returns a URL
 * for a small representative image; callers fall back to a color swatch when
 * null is returned (e.g. GFM before its first scene loads).
 *
 * Representative region: western North Pacific / Philippines approach —
 * reliably inside VIIRS, IMERG and EUMETSAT mosaic coverage.
 */
const THUMB_LON = 140
const THUMB_LAT = 10
const THUMB_Z = 5

// WMS 1.1.1 uses lon/lat axis order for EPSG:4326.
const WMS_BBOX = '100,0,170,30'
const WMS_TIME = () => new Date().toISOString().replace(/\.\d{3}Z$/, 'Z')

function slippy(lon: number, lat: number, z: number) {
  const n = 2 ** z
  const x = Math.floor(((lon + 180) / 360) * n)
  const latRad = (lat * Math.PI) / 180
  const y = Math.floor(
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) *
      n,
  )
  return { x, y }
}

/** Time bucket matching the layer's GIBS lag, so a real granule exists. */
function gibsTime(refreshMs: number, lagMs: number): string {
  const bucket = Math.floor((Date.now() - lagMs) / refreshMs) * refreshMs
  return new Date(bucket).toISOString().slice(0, 19) + 'Z'
}

const GIBS_LAYERS: Partial<Record<WeatherLayer, { provider: string; refreshMs: number; lagMs: number }>> = {
  clouds: { provider: 'viirsN20', refreshMs: 24 * 60 * 60_000, lagMs: 24 * 60 * 60_000 },
  thermal: { provider: 'thermal', refreshMs: 24 * 60 * 60_000, lagMs: 24 * 60 * 60_000 },
  precipitation: { provider: 'imerg', refreshMs: 24 * 60 * 60_000, lagMs: 36 * 60 * 60_000 },
}

const WMS_LAYERS: Partial<Record<WeatherLayer, string>> = {
  himawari: 'mumi:worldcloudmap_ir108',
  airmass: 'mumi:wideareacoverage_rgb_airmass',
}

function gibsThumb(providerKey: string, refreshMs: number, lagMs: number): string {
  const { x, y } = slippy(THUMB_LON, THUMB_LAT, THUMB_Z)
  return providers[providerKey as keyof typeof providers].url
    .replace('{time}', encodeURIComponent(gibsTime(refreshMs, lagMs)))
    .replace('{z}', String(THUMB_Z))
    .replace('{y}', String(y))
    .replace('{x}', String(x))
}

function wmsThumb(layer: string): string {
  return (
    'https://view.eumetsat.int/geoserver/wms?service=WMS&version=1.1.1' +
    '&request=GetMap&layers=' + encodeURIComponent(layer) +
    '&styles=&srs=EPSG%3A4326&bbox=' + WMS_BBOX +
    '&width=160&height=90&format=image%2Fpng&time=' + encodeURIComponent(WMS_TIME())
  )
}

export function basemapThumb(
  id: string,
  weatherId: WeatherLayer | null,
  gfmScenes: GfmScene[],
): string | null {
  if (id === 'street') {
    const { x, y } = slippy(THUMB_LON, THUMB_LAT, THUMB_Z)
    return `https://tile.openstreetmap.org/${THUMB_Z}/${x}/${y}.png`
  }
  if (id === 'satellite') {
    const { x, y } = slippy(THUMB_LON, THUMB_LAT, THUMB_Z)
    return `https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${THUMB_Z}/${y}/${x}`
  }
  if (id === 'gfm') {
    const scene = gfmScenes[0]
    if (!scene) return null
    const { x, y } = slippy(
      (scene.bounds.west + scene.bounds.east) / 2,
      (scene.bounds.south + scene.bounds.north) / 2,
      8,
    )
    return scene.tileUrl
      .replace('{z}', '8')
      .replace('{x}', String(x))
      .replace('{y}', String(y))
  }
  if (weatherId) {
    const gibs = GIBS_LAYERS[weatherId]
    if (gibs) return gibsThumb(gibs.provider, gibs.refreshMs, gibs.lagMs)
    const wms = WMS_LAYERS[weatherId]
    if (wms) return wmsThumb(wms)
  }
  return null
}

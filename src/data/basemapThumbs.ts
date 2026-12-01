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

function gibsThumb(providerKey: string, refreshMs: number, lagMs: number): string {
  const { x, y } = slippy(THUMB_LON, THUMB_LAT, THUMB_Z)
  return providers[providerKey as keyof typeof providers].url
    .replace('{time}', encodeURIComponent(gibsTime(refreshMs, lagMs)))
    .replace('{z}', String(THUMB_Z))
    .replace('{y}', String(y))
    .replace('{x}', String(x))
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
    return providers.satellite.url
      .replace('{z}', String(THUMB_Z))
      .replace('{y}', String(y))
      .replace('{x}', String(x))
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
  }
  return null
}

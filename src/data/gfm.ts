/**
 * Copernicus Emergency Management Service — Global Flood Monitoring (GFM).
 * Public STAC catalog + TiTiler COG tiles; no account required for catalog
 * and tile access. Products are satellite-derived (Sentinel-1 SAR) observed
 * flood extent — model output, not surveyed inundation or an official warning.
 */

export interface GfmScene {
  id: string
  datetime: number
  bounds: { west: number; south: number; east: number; north: number }
  tileUrl: string
  /** Cloud-optimised GeoTIFF used for point sampling and metadata. */
  cogUrl: string | null
  likelihoodUrl: string | null
  waterUrl: string | null
  resolutionM: number | null
  source: string | null
  floodedPixels: number | null
  floodablePixels: number | null
}

const STAC_URL = 'https://stac.eodc.eu/api/v1/search'
const TILEJSON_TIMEOUT_MS = 10_000
const MAX_SCENES = 8

const finite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value)
const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' ? (value as Record<string, unknown>) : {}

interface ViewBounds {
  west: number
  south: number
  east: number
  north: number
}

function asset(assets: Record<string, unknown>, key: string) {
  return record(assets[key])
}

function assetHref(assets: Record<string, unknown>, key: string) {
  const value = asset(assets, key).href
  return typeof value === 'string' && value ? value : null
}

function assetResolution(assets: Record<string, unknown>, key: string) {
  const bands = asset(assets, key)['raster:bands']
  if (!Array.isArray(bands)) return null
  for (const band of bands) {
    const resolution = record(band).spatial_resolution
    if (finite(resolution) && resolution > 0) return resolution
  }
  return null
}

function sceneMetadata(feature: Record<string, unknown>) {
  const properties = record(feature.properties)
  const assets = record(feature.assets)
  const bbox = feature.bbox
  const datetime = Date.parse(String(properties.datetime ?? ''))
  if (
    !Array.isArray(bbox) ||
    bbox.length !== 4 ||
    !bbox.every(finite) ||
    !Number.isFinite(datetime)
  )
    return null
  const gsd = properties.gsd
  return {
    id: String(feature.id ?? `${datetime}`),
    datetime,
    bounds: {
      west: bbox[0],
      south: bbox[1],
      east: bbox[2],
      north: bbox[3],
    },
    tileJsonHref: assetHref(assets, 'tilejson'),
    cogUrl: assetHref(assets, 'ensemble_flood_extent'),
    likelihoodUrl: assetHref(assets, 'ensemble_likelihood'),
    waterUrl: assetHref(assets, 'ensemble_water_extent'),
    resolutionM:
      finite(gsd) && gsd > 0
        ? gsd
        : assetResolution(assets, 'ensemble_flood_extent'),
    source:
      typeof properties.parent === 'string'
        ? properties.parent
        : typeof properties.constellation === 'string'
          ? properties.constellation
          : null,
    floodedPixels: finite(properties.flooded_pixels)
      ? properties.flooded_pixels
      : null,
    floodablePixels: finite(properties.floodable_pixels)
      ? properties.floodable_pixels
      : null,
  }
}

async function queryStac(
  bounds: ViewBounds,
  days: number,
  fetcher: typeof fetch,
  limit: number,
): Promise<Record<string, unknown>[]> {
  // Antimeridian-spanning views are not queried; STAC bbox requires west<east.
  if (bounds.east <= bounds.west) return []
  const end = new Date()
  const start = new Date(end.getTime() - days * 86_400_000)
  const response = await fetcher(STAC_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(15_000),
    body: JSON.stringify({
      collections: ['GFM'],
      bbox: [bounds.west, bounds.south, bounds.east, bounds.north],
      datetime: `${start.toISOString()}/${end.toISOString()}`,
      limit,
      sortby: [{ field: 'datetime', direction: 'desc' }],
    }),
  })
  if (!response.ok)
    throw new Error(`GFM catalog request failed (${response.status})`)
  const data = record(await response.json())
  return Array.isArray(data.features)
    ? data.features.map((feature) => record(feature))
    : []
}

export async function searchGfmScenes(
  bounds: ViewBounds,
  days = 3,
  fetcher: typeof fetch = fetch,
): Promise<GfmScene[]> {
  const features = await queryStac(bounds, days, fetcher, 20)
  const scenes: GfmScene[] = []
  for (const feature of features) {
    const meta = sceneMetadata(feature)
    if (!meta) continue
    // The catalog's tilejson asset can 500 upstream; fall back to building a
    // TiTiler tilejson request from the ensemble_flood_extent COG href.
    const candidates = [
      ...(meta.tileJsonHref ? [meta.tileJsonHref] : []),
      ...(meta.cogUrl
        ? [
            `https://titiler.services.eodc.eu/cog/tilejson.json?url=${encodeURIComponent(meta.cogUrl)}&return_mask=True`,
          ]
        : []),
    ]
    for (const candidate of candidates) {
      try {
        const tj = await fetcher(candidate, {
          signal: AbortSignal.timeout(TILEJSON_TIMEOUT_MS),
        })
        if (!tj.ok) continue
        const doc = record(await tj.json())
        const tiles = doc.tiles
        const template = Array.isArray(tiles) ? tiles[0] : null
        if (typeof template !== 'string' || !template.includes('{z}')) continue
        // TileJSON bounds are the actual COG footprint — much tighter than the
        // buffered STAC item bbox, so off-footprint tiles are never requested.
        const tjBounds = doc.bounds
        const tight =
          Array.isArray(tjBounds) &&
          tjBounds.length === 4 &&
          tjBounds.every(finite)
            ? {
                west: tjBounds[0],
                south: tjBounds[1],
                east: tjBounds[2],
                north: tjBounds[3],
              }
            : null
        scenes.push({
          id: meta.id,
          datetime: meta.datetime,
          bounds: tight ?? meta.bounds,
          tileUrl: `${template}&colormap_name=blues`,
          cogUrl: meta.cogUrl,
          likelihoodUrl: meta.likelihoodUrl,
          waterUrl: meta.waterUrl,
          resolutionM: meta.resolutionM,
          source: meta.source,
          floodedPixels: meta.floodedPixels,
          floodablePixels: meta.floodablePixels,
        })
        break
      } catch {
        /* Try the next tilejson candidate. */
      }
    }
    if (scenes.length >= MAX_SCENES) break
  }
  return scenes
}

/**
 * Catalog items intersecting a point. Unlike searchGfmScenes this does not
 * resolve tile templates — inspection needs the COG assets for point sampling.
 */
export async function searchGfmScenesAt(
  longitude: number,
  latitude: number,
  days = 14,
  fetcher: typeof fetch = fetch,
): Promise<GfmScene[]> {
  if (
    !Number.isFinite(longitude) ||
    !Number.isFinite(latitude) ||
    Math.abs(longitude) > 180 ||
    Math.abs(latitude) > 85
  )
    return []
  const halfLat = 0.02
  const halfLon = 0.02 / Math.max(0.2, Math.cos((latitude * Math.PI) / 180))
  const features = await queryStac(
    {
      west: Math.max(-180, longitude - halfLon),
      south: Math.max(-85, latitude - halfLat),
      east: Math.min(180, longitude + halfLon),
      north: Math.min(85, latitude + halfLat),
    },
    days,
    fetcher,
    8,
  )
  const scenes: GfmScene[] = []
  for (const feature of features) {
    const meta = sceneMetadata(feature)
    if (!meta) continue
    scenes.push({
      id: meta.id,
      datetime: meta.datetime,
      bounds: meta.bounds,
      tileUrl: '',
      cogUrl: meta.cogUrl,
      likelihoodUrl: meta.likelihoodUrl,
      waterUrl: meta.waterUrl,
      resolutionM: meta.resolutionM,
      source: meta.source,
      floodedPixels: meta.floodedPixels,
      floodablePixels: meta.floodablePixels,
    })
  }
  return scenes
}

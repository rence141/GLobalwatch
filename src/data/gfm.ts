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

export async function searchGfmScenes(
  bounds: ViewBounds,
  days = 3,
  fetcher: typeof fetch = fetch,
): Promise<GfmScene[]> {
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
      limit: 20,
      sortby: [{ field: 'datetime', direction: 'desc' }],
    }),
  })
  if (!response.ok) throw new Error(`GFM catalog request failed (${response.status})`)
  const data = record(await response.json())
  const features = Array.isArray(data.features) ? data.features : []
  const scenes: GfmScene[] = []
  for (const raw of features) {
    const feature = record(raw),
      properties = record(feature.properties),
      assets = record(feature.assets)
    const tilejson = record(assets.tilejson).href
    const ensembleHref = record(assets.ensemble_flood_extent).href
    const bbox = feature.bbox
    const datetime = Date.parse(String(properties.datetime ?? ''))
    if (
      (typeof tilejson !== 'string' && typeof ensembleHref !== 'string') ||
      !Array.isArray(bbox) ||
      bbox.length !== 4 ||
      !bbox.every(finite) ||
      !Number.isFinite(datetime)
    )
      continue
    // The catalog's tilejson asset can 500 upstream; fall back to building a
    // TiTiler tilejson request from the ensemble_flood_extent COG href.
    const candidates = [
      ...(typeof tilejson === 'string' ? [tilejson] : []),
      ...(typeof ensembleHref === 'string'
        ? [
            `https://titiler.services.eodc.eu/cog/tilejson.json?url=${encodeURIComponent(ensembleHref)}&return_mask=True`,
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
          id: String(feature.id ?? `${datetime}`),
          datetime,
          bounds: tight ?? {
            west: bbox[0],
            south: bbox[1],
            east: bbox[2],
            north: bbox[3],
          },
          tileUrl: `${template}&colormap_name=blues`,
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

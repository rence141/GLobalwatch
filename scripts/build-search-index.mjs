import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const directory = new URL('../public/data/', import.meta.url)

/** Natural Earth leaves ISO_A3 blank for a few disputed or dependent areas. */
const SPECIAL_COUNTRY_CODES = {
  France: 'FRA',
  Norway: 'NOR',
  'N. Cyprus': 'CYP',
  Somaliland: 'SOM',
}

async function loadEezBounds() {
  try {
    const data = JSON.parse(
      await readFile(new URL('eez-bounds.json', directory), 'utf8'),
    )
    return data.bounds ?? data
  } catch {
    return {}
  }
}

function countryCode(feature) {
  const iso = String(feature.properties.ISO_A3 ?? '')
  if (iso && iso !== '-99') return iso
  return SPECIAL_COUNTRY_CODES[feature.properties.NAME] ?? null
}

function usableBounds(bounds) {
  return (
    bounds &&
    [bounds.west, bounds.south, bounds.east, bounds.north].every(Number.isFinite) &&
    bounds.west !== bounds.east &&
    bounds.south < bounds.north
  )
}

export async function buildSearchIndex() {
  const result = []
  const eezBounds = await loadEezBounds()
  for (const kind of ['countries', 'cities', 'airports', 'ports']) {
    const data = JSON.parse(
      await readFile(new URL(`${kind}.geojson`, directory), 'utf8'),
    )
    for (const feature of data.features) {
      let destination
      let extent
      if (kind === 'countries') {
        const eez = eezBounds[countryCode(feature)]
        if (eez && usableBounds(eez.bounds)) {
          destination = { type: 'bounds', ...eez.bounds }
          extent = eez.kind === 'land' ? 'land' : 'eez'
        }
      }
      if (destination) {
        // EEZ reference extent selected above.
      } else if (feature.geometry.type === 'Point') {
        const [longitude, latitude] = feature.geometry.coordinates
        destination = { type: 'point', longitude, latitude }
      } else {
        const points = []
        function visit(value) {
          if (typeof value[0] === 'number') points.push(value)
          else value.forEach(visit)
        }
        visit(feature.geometry.coordinates)
        const longitudes = [...new Set(points.map(([lon]) => lon))].sort(
          (a, b) => a - b,
        )
        let largestGap = -1,
          west = -180,
          east = 180
        for (let i = 0; i < longitudes.length; i++) {
          const next = longitudes[(i + 1) % longitudes.length]
          const gap =
            (i === longitudes.length - 1 ? next + 360 : next) - longitudes[i]
          if (gap > largestGap) {
            largestGap = gap
            west = next
            east = longitudes[i]
          }
        }
        destination = {
          type: 'bounds',
          west,
          south: Math.min(...points.map((p) => p[1])),
          east,
          north: Math.max(...points.map((p) => p[1])),
        }
        if (destination.south <= -89.999 || destination.north >= 89.999) {
          destination.west = -180
          destination.east = 180
        }
        if (kind === 'countries') extent = 'land'
      }
      result.push({
        name: String(feature.properties.NAME ?? feature.properties.name),
        kind,
        ...(extent ? { extent } : {}),
        ...(feature.properties.iata_code
          ? { iata: feature.properties.iata_code }
          : {}),
        destination,
      })
    }
  }
  return result
}
export async function buildRenderLayers() {
  const layers = {}
  for (const kind of ['countries', 'cities', 'airports', 'ports']) {
    const source = JSON.parse(
      await readFile(new URL(`${kind}.geojson`, directory), 'utf8'),
    )
    layers[kind] = {
      type: 'FeatureCollection',
      features: source.features.map((feature) => ({
        type: 'Feature',
        properties: {
          name: String(feature.properties.NAME ?? feature.properties.name),
          ...(kind === 'countries' ? {
            labelLongitude: feature.properties.LABEL_X,
            labelLatitude: feature.properties.LABEL_Y,
            labelRank: feature.properties.LABELRANK,
          } : {}),
          // City temperature labels show the most important places first.
          ...(kind === 'cities' ? {
            population: Number(feature.properties.POP_MAX) || 0,
            labelRank: feature.properties.LABELRANK,
          } : {}),
        },
        geometry: feature.geometry,
      })),
    }
  }
  return layers
}
if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const index = await buildSearchIndex()
  const json = JSON.stringify(index)
  await writeFile(new URL('search-index.json', directory), json + '\n')
  console.log(
    `Place index: ${index.length} entries, ${Buffer.byteLength(json)} bytes.`,
  )
  await mkdir(new URL('render/', directory), { recursive: true })
  for (const [kind, layer] of Object.entries(await buildRenderLayers())) {
    const json = JSON.stringify(layer)
    await writeFile(new URL(`render/${kind}.geojson`, directory), json + '\n')
    console.log(`${kind} render layer: ${Buffer.byteLength(json)} bytes.`)
  }
}

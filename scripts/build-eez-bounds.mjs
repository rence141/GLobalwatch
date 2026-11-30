import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

/**
 * Builds compact country/territory EEZ extents and simplified EEZ polygons
 * from the Marine Regions "Union of World Country Boundaries and EEZs" dataset.
 *
 * Source: Flanders Marine Institute (2024). Union of the ESRI Country shapefile
 * and the Exclusive Economic Zones (version 4).
 * https://doi.org/10.14284/698
 *
 * The source is intentionally not bundled. Pass a local copy with EEZ_SOURCE,
 * or let this script fetch the prepared GeoJSON from the lsdch mirror.
 */
const SOURCE_URL =
  'https://raw.githubusercontent.com/lsdch/countries-boundaries/main/data/EEZ_land_union_v4_202410.json'
const output = new URL('../public/data/eez-bounds.json', import.meta.url)
const polygonsOutput = new URL(
  '../public/data/eez-polygons.json',
  import.meta.url,
)
const countriesInput = new URL(
  '../public/data/countries.geojson',
  import.meta.url,
)
const PRECISION = 5
const POLYGON_PRECISION = 4
const SIMPLIFY_TOLERANCE = 0.02

/** Natural Earth leaves ISO_A3 blank for a few disputed or dependent areas. */
const SPECIAL_COUNTRY_CODES = {
  France: 'FRA',
  Norway: 'NOR',
  'N. Cyprus': 'CYP',
  Somaliland: 'SOM',
}

function visitPoints(coordinates, visit) {
  if (typeof coordinates[0] === 'number') {
    visit(coordinates)
    return
  }
  for (const child of coordinates) visitPoints(child, visit)
}

function segmentSquareDistance(point, a, b) {
  let x = a[0]
  let y = a[1]
  let dx = b[0] - x
  let dy = b[1] - y
  if (dx !== 0 || dy !== 0) {
    const t = ((point[0] - x) * dx + (point[1] - y) * dy) / (dx * dx + dy * dy)
    if (t > 1) {
      x = b[0]
      y = b[1]
    } else if (t > 0) {
      x += dx * t
      y += dy * t
    }
  }
  dx = point[0] - x
  dy = point[1] - y
  return dx * dx + dy * dy
}

function simplifyDouglasPeucker(points, sqTolerance) {
  if (points.length <= 4) return points
  const keep = new Uint8Array(points.length)
  keep[0] = 1
  keep[points.length - 1] = 1
  const stack = [[0, points.length - 1]]
  while (stack.length) {
    const [first, last] = stack.pop()
    let maxDistance = 0
    let index = -1
    for (let i = first + 1; i < last; i++) {
      const distance = segmentSquareDistance(
        points[i],
        points[first],
        points[last],
      )
      if (distance > maxDistance) {
        maxDistance = distance
        index = i
      }
    }
    if (maxDistance > sqTolerance && index !== -1) {
      keep[index] = 1
      stack.push([first, index], [index, last])
    }
  }
  const result = []
  for (let i = 0; i < points.length; i++) {
    if (keep[i]) result.push(points[i])
  }
  return result
}

function simplifyRing(ring, tolerance, precision) {
  const simplified = simplifyDouglasPeucker(ring, tolerance * tolerance)
  if (simplified.length < 4) return null
  const rounded = simplified.map(([lon, lat]) => [
    Number(lon.toFixed(precision)),
    Number(lat.toFixed(precision)),
  ])
  const deduped = [rounded[0]]
  for (let i = 1; i < rounded.length; i++) {
    const prev = deduped[deduped.length - 1]
    if (rounded[i][0] !== prev[0] || rounded[i][1] !== prev[1]) {
      deduped.push(rounded[i])
    }
  }
  const first = deduped[0]
  const last = deduped[deduped.length - 1]
  if (last[0] !== first[0] || last[1] !== first[1]) {
    deduped.push([first[0], first[1]])
  }
  return deduped.length >= 4 ? deduped : null
}

function simplifyGeometryPolygons(geometry, tolerance, precision) {
  const rawPolygons =
    geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates
  const polygons = []
  for (const polygon of rawPolygons) {
    const outer = simplifyRing(polygon[0], tolerance, precision)
    if (!outer) continue
    const holes = []
    for (let i = 1; i < polygon.length; i++) {
      const hole = simplifyRing(polygon[i], tolerance, precision)
      if (hole) holes.push(hole)
    }
    polygons.push([outer, ...holes])
  }
  return polygons
}

function countryCode(feature) {
  const iso = String(feature.properties?.ISO_A3 ?? '')
  if (iso && iso !== '-99') return iso
  return SPECIAL_COUNTRY_CODES[feature.properties?.NAME] ?? null
}

/**
 * Returns the smallest longitude arc that contains every longitude, so
 * dateline-spanning EEZs are framed without expanding to the whole world.
 */
export function minimalBounds(points) {
  const longitudes = [
    ...new Set(points.map(([longitude]) => Number(longitude.toFixed(PRECISION)))),
  ].sort((a, b) => a - b)
  const latitudes = points.map(([, latitude]) => latitude)
  let largestGap = -1
  let west = -180
  let east = 180
  for (let index = 0; index < longitudes.length; index++) {
    const next = longitudes[(index + 1) % longitudes.length]
    const gap =
      (index === longitudes.length - 1 ? next + 360 : next) - longitudes[index]
    if (gap > largestGap) {
      largestGap = gap
      west = next
      east = longitudes[index]
    }
  }
  const width = (east - west + 360) % 360
  if (width < 0.01) {
    west = Math.max(-180, west - 0.01)
    east = Math.min(180, east + 0.01)
  }
  if (width > 359.99) {
    west = -180
    east = 180
  }
  return {
    west: Number(west.toFixed(PRECISION)),
    east: Number(east.toFixed(PRECISION)),
    south: Number(Math.min(...latitudes).toFixed(PRECISION)),
    north: Number(Math.max(...latitudes).toFixed(PRECISION)),
  }
}

async function readEezSource(sourceUrl = process.env.EEZ_SOURCE ?? SOURCE_URL) {
  return sourceUrl.startsWith('http://') || sourceUrl.startsWith('https://')
    ? await (await fetch(sourceUrl)).json()
    : JSON.parse(await readFile(sourceUrl, 'utf8'))
}

function collectEezGroups(source) {
  const groups = new Map()
  for (const feature of source.features) {
    const properties = feature.properties ?? {}
    // Ambiguous claims and joint regimes are not part of a resolved country EEZ.
    if (
      properties.POL_TYPE === 'Overlapping claim' ||
      properties.POL_TYPE === 'Joint regime (EEZ)'
    )
      continue
    // Subdivisions such as Hawaii or Alaska have no ISO territory code.
    const code = properties.ISO_TER1 || properties.ISO_SOV1
    if (!code || !feature.geometry) continue
    let group = groups.get(code)
    if (!group) {
      group = {
        name:
          (properties.ISO_TER1 ? properties.TERRITORY1 : properties.SOVEREIGN1) ||
          properties.TERRITORY1 ||
          code,
        kind:
          properties.POL_TYPE === 'Landlocked country' ? 'land' : 'eez',
        points: [],
        features: [],
      }
      groups.set(code, group)
    }
    if (properties.POL_TYPE !== 'Landlocked country') group.kind = 'eez'
    group.features.push(feature)
    visitPoints(feature.geometry.coordinates, (point) => group.points.push(point))
  }
  return groups
}

function formatBoundsResult(groups) {
  const bounds = {}
  for (const code of [...groups.keys()].sort()) {
    const group = groups.get(code)
    bounds[code] = {
      name: group.name,
      kind: group.kind,
      bounds: minimalBounds(group.points),
    }
  }
  return {
    _source:
      'Marine Regions / VLIZ — Union of the ESRI Country shapefile and the Exclusive Economic Zones (v4)',
    _citation: 'https://doi.org/10.14284/698',
    _note:
      'Bounding rectangles derived from resolved EEZ / land-union polygons. Ambiguous overlapping claims and joint regimes are excluded. Reference extents only, not legal boundaries; landlocked countries have no EEZ and use their land extent.',
    bounds,
  }
}

function formatPolygonsResult(groups, countries) {
  const polygons = {}
  for (const feature of countries.features) {
    const name = String(feature.properties?.NAME ?? feature.properties?.name)
    const code = countryCode(feature)
    const group = code ? groups.get(code) : undefined
    const simplified = []
    if (group) {
      for (const eezFeature of group.features) {
        simplified.push(
          ...simplifyGeometryPolygons(
            eezFeature.geometry,
            SIMPLIFY_TOLERANCE,
            POLYGON_PRECISION,
          ),
        )
      }
    } else if (feature.geometry) {
      simplified.push(
        ...simplifyGeometryPolygons(
          feature.geometry,
          SIMPLIFY_TOLERANCE,
          POLYGON_PRECISION,
        ),
      )
    }
    if (simplified.length === 0) continue
    polygons[name] =
      simplified.length === 1
        ? { type: 'Polygon', coordinates: simplified[0] }
        : { type: 'MultiPolygon', coordinates: simplified }
  }
  return {
    _source:
      'Marine Regions / VLIZ — Union of the ESRI Country shapefile and the Exclusive Economic Zones (v4), with Natural Earth fallback where resolved EEZ polygons are absent',
    _citation: 'https://doi.org/10.14284/698',
    _note:
      'Simplified country EEZ / land-union polygons for overview framing and report filtering. Ambiguous overlapping claims and joint regimes are excluded. Reference boundaries only, not legal maritime boundaries.',
    polygons,
  }
}

export async function buildEezBounds(
  sourceUrl = process.env.EEZ_SOURCE ?? SOURCE_URL,
) {
  const source = await readEezSource(sourceUrl)
  return formatBoundsResult(collectEezGroups(source))
}

export async function buildEezPolygons(
  sourceUrl = process.env.EEZ_SOURCE ?? SOURCE_URL,
  countriesPath = countriesInput,
) {
  const [source, countries] = await Promise.all([
    readEezSource(sourceUrl),
    readFile(countriesPath, 'utf8').then(JSON.parse),
  ])
  return formatPolygonsResult(collectEezGroups(source), countries)
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const [source, countries] = await Promise.all([
    readEezSource(),
    readFile(countriesInput, 'utf8').then(JSON.parse),
  ])
  const groups = collectEezGroups(source)
  const boundsResult = formatBoundsResult(groups)
  const boundsJson = JSON.stringify(boundsResult)
  await writeFile(output, boundsJson + '\n')
  console.log(
    `EEZ bounds: ${Object.keys(boundsResult.bounds).length} entries, ${Buffer.byteLength(boundsJson)} bytes.`,
  )

  const polygonsResult = formatPolygonsResult(groups, countries)
  const polygonsJson = JSON.stringify(polygonsResult)
  await writeFile(polygonsOutput, polygonsJson + '\n')
  console.log(
    `EEZ polygons: ${Object.keys(polygonsResult.polygons).length} entries, ${Buffer.byteLength(polygonsJson)} bytes.`,
  )
}

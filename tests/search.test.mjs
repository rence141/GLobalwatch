import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { pointInGeometry } from '../src/data/area.ts'
import {
  buildSearchIndex,
  buildRenderLayers,
} from '../scripts/build-search-index.mjs'

test('compact search preserves all source places, IATA lookup and dateline-aware country navigation', async () => {
  const expected = await buildSearchIndex()
  const actual = JSON.parse(
    await readFile(
      new URL('../public/data/search-index.json', import.meta.url),
      'utf8',
    ),
  )
  assert.deepEqual(actual, expected)
  assert.equal(actual.length, 2394)
  assert.equal(
    actual.find((entry) => entry.iata === 'MNL').destination.type,
    'point',
  )
  assert.ok(
    actual.some((entry) => entry.name === 'Manila' && entry.kind === 'cities'),
  )
  const philippines = actual.find(
    (entry) => entry.name === 'Philippines' && entry.kind === 'countries',
  )
  assert.equal(philippines.extent, 'eez')
  assert.ok(
    philippines.destination.west < 117,
    'Philippines framing should include its EEZ, not only its land bounds',
  )
  assert.equal(
    actual.find(
      (entry) => entry.name === 'Mongolia' && entry.kind === 'countries',
    ).extent,
    'land',
    'landlocked countries keep a land extent',
  )
  const fiji = actual.find((entry) => entry.name === 'Fiji').destination
  assert.ok(
    fiji.west > fiji.east,
    'Fiji bounds should cross the antimeridian, not span almost the whole globe',
  )
  const antarctica = actual.find(
    (entry) => entry.name === 'Antarctica',
  ).destination
  assert.equal(antarctica.west, -180)
  assert.equal(antarctica.east, 180)
})

test('real EEZ polygons cover every country and filter inside/outside the bounding box', async () => {
  const index = JSON.parse(
    await readFile(
      new URL('../public/data/search-index.json', import.meta.url),
      'utf8',
    ),
  )
  const eezPolygons = JSON.parse(
    await readFile(
      new URL('../public/data/eez-polygons.json', import.meta.url),
      'utf8',
    ),
  )
  const countries = index.filter((entry) => entry.kind === 'countries')
  for (const country of countries) {
    const geom = eezPolygons.polygons[country.name]
    assert.ok(geom, `Missing EEZ polygon for ${country.name}`)
    assert.ok(geom.type === 'Polygon' || geom.type === 'MultiPolygon')
  }

  const phlPoly = eezPolygons.polygons.Philippines
  assert.equal(
    pointInGeometry(phlPoly, 121.0, 14.6),
    true,
    'Manila must lie inside Philippines EEZ polygon',
  )
  assert.equal(
    pointInGeometry(phlPoly, 116.1, 5.9),
    false,
    'Sabah (inside Philippines bounding rectangle, outside EEZ) must be excluded by real EEZ polygon',
  )
})

test('lightweight render layers preserve original names and exact source geometry', async () => {
  for (const [kind, layer] of Object.entries(await buildRenderLayers())) {
    const original = JSON.parse(
      await readFile(
        new URL(`../public/data/${kind}.geojson`, import.meta.url),
        'utf8',
      ),
    )
    const generated = JSON.parse(
      await readFile(
        new URL(`../public/data/render/${kind}.geojson`, import.meta.url),
        'utf8',
      ),
    )
    assert.deepEqual(generated, layer)
    assert.equal(layer.features.length, original.features.length)
    layer.features.forEach((feature, index) => {
      assert.deepEqual(feature.geometry, original.features[index].geometry)
      assert.equal(
        feature.properties.name,
        original.features[index].properties.NAME ??
          original.features[index].properties.name,
      )
    })
  }
})

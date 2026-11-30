import test from 'node:test'
import assert from 'node:assert/strict'
import {
  parseEarthquakeFeed,
  snapshotFreshness,
} from '../src/data/earthquakes.ts'
import {
  containsPoint,
  boundsFromCorners,
  isBounds,
  pointInGeometry,
  areaContainsPoint,
} from '../src/data/area.ts'

const now = Date.UTC(2026, 10, 30, 1, 0, 0)
const report = (id, coordinates, properties = {}) => ({
  type: 'Feature',
  id,
  geometry: { type: 'Point', coordinates },
  properties: {
    time: now - 1000,
    updated: now,
    type: 'earthquake',
    status: 'automatic',
    ...properties,
  },
})

test('USGS parsing preserves unknown magnitude/depth, source types and source times without inventing severity', () => {
  const parsed = parseEarthquakeFeed({
    type: 'FeatureCollection',
    metadata: { generated: now, status: 200 },
    features: [
      report('test-null', [121, 14, null], {
        mag: null,
        time: now - 5000,
        url: 'javascript:alert(1)',
      }),
      report('test-zero', [122, 15, 0], {
        mag: 0,
        place: 'TEST ONLY quarry blast',
        type: 'quarry blast',
        url: 'https://earthquake.usgs.gov/earthquakes/eventpage/test',
      }),
    ],
  })
  assert.equal(parsed.reports[0].id, 'test-zero')
  assert.equal(parsed.reports[0].magnitude, 0)
  assert.equal(parsed.reports[0].depthKm, 0)
  assert.equal(parsed.reports[0].eventType, 'quarry blast')
  assert.equal(parsed.reports[1].magnitude, null)
  assert.equal(parsed.reports[1].depthKm, null)
  assert.equal(parsed.reports[1].url, null)
  assert.equal(parsed.reports[1].place, 'Location not supplied')
  assert.equal(parsed.reports[1].occurredAt, now - 5000)
  assert.equal(parsed.generatedAt, now)
})

test('invalid coordinates, missing event times and duplicate reports are omitted; invalid feeds fail instead of becoming zero reports', () => {
  const parsed = parseEarthquakeFeed({
    type: 'FeatureCollection',
    features: [
      report('a', [179, -17, 10]),
      report('a', [179, -17, 10]),
      report('b', [0, 91, 10]),
      report('c', [121, 14, 10], { time: null }),
    ],
  })
  assert.equal(parsed.reports.length, 1)
  assert.equal(parsed.omitted, 3)
  assert.equal(parsed.generatedAt, null)
  assert.throws(() =>
    parseEarthquakeFeed({ type: 'FeatureCollection', features: null }),
  )
  assert.throws(() =>
    parseEarthquakeFeed({
      type: 'FeatureCollection',
      features: [],
      metadata: { status: 503 },
    }),
  )
})

test('missing/future source timestamps remain unknown and outdated snapshots are not labelled recent', () => {
  assert.equal(snapshotFreshness(null, now), 'unknown')
  assert.equal(snapshotFreshness(now + 6 * 60_000, now), 'unknown')
  assert.equal(snapshotFreshness(now - 11 * 60_000, now), 'stale')
  assert.equal(snapshotFreshness(now - 60_000, now), 'recent')
})

test('area filtering and map selection support the antimeridian without treating an entire hemisphere as selected', () => {
  const area = boundsFromCorners(
    { longitude: 175, latitude: -20 },
    { longitude: -175, latitude: -10 },
  )
  assert.equal(area.west, 175)
  assert.equal(area.east, -175)
  assert.equal(containsPoint(area, 179, -17), true)
  assert.equal(containsPoint(area, -179, -17), true)
  assert.equal(containsPoint(area, 0, -17), false)
  assert.equal(containsPoint(area, 179, 0), false)
  assert.equal(isBounds({ west: 10, east: 10, south: -1, north: 1 }), false)
  assert.equal(isBounds({ west: 180, east: -180, south: -1, north: 1 }), false)
  assert.equal(isBounds({ west: -180, east: 180, south: -90, north: 90 }), true)
  assert.throws(() =>
    boundsFromCorners(
      { longitude: 121, latitude: 14 },
      { longitude: 121, latitude: 14 },
    ),
  )
})

test('pointInGeometry and areaContainsPoint respect real polygon shapes and enclave holes', () => {
  const donut = {
    type: 'Polygon',
    coordinates: [
      [
        [0, 0],
        [10, 0],
        [10, 10],
        [0, 10],
        [0, 0],
      ],
      [
        [3, 3],
        [7, 3],
        [7, 7],
        [3, 7],
        [3, 3],
      ],
    ],
  }
  assert.equal(pointInGeometry(donut, 1, 1), true)
  assert.equal(pointInGeometry(donut, 5, 5), false)
  assert.equal(pointInGeometry(donut, 11, 5), false)

  const multi = {
    type: 'MultiPolygon',
    coordinates: [
      [
        [
          [178, -20],
          [180, -20],
          [180, -15],
          [178, -15],
          [178, -20],
        ],
      ],
      [
        [
          [-180, -20],
          [-178, -20],
          [-178, -15],
          [-180, -15],
          [-180, -20],
        ],
      ],
    ],
  }
  const fijiArea = {
    name: 'Fiji',
    origin: 'reference',
    bounds: { west: 178, south: -20, east: -178, north: -15 },
  }
  assert.equal(areaContainsPoint(fijiArea, 179, -17, multi), true)
  assert.equal(areaContainsPoint(fijiArea, -179, -17, multi), true)
  assert.equal(areaContainsPoint(fijiArea, 0, -17, multi), false)
})

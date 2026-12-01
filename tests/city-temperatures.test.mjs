import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  cityTemperatureBatches,
  parseCityTemperatures,
} from '../src/data/cityTemperatures.ts'

const points = [
  { name: 'Manila', longitude: 120.9842, latitude: 14.5995 },
  { name: 'Tokyo', longitude: 139.6917, latitude: 35.6895 },
  { name: 'Reykjavik', longitude: -21.8277, latitude: 64.1265 },
]

test('city coordinates are split into bounded Open-Meteo requests', () => {
  const batches = cityTemperatureBatches(points, 2)
  assert.deepEqual(
    batches.map((batch) => batch.map((point) => point.name)),
    [['Manila', 'Tokyo'], ['Reykjavik']],
  )
  assert.deepEqual(cityTemperatureBatches([], 2), [])
  assert.throws(() => cityTemperatureBatches(points, 0), /batch size/)
})

test('one record per city keeps its temperature, with missing values unknown', () => {
  const rows = parseCityTemperatures(
    [
      { current: { temperature_2m: 29.4 } },
      { current: { temperature_2m: null } },
      { current: { temperature_2m: -3.2 } },
    ],
    points,
  )
  assert.deepEqual(
    rows.map((row) => row.temperatureC),
    [29.4, null, -3.2],
  )
  assert.deepEqual(rows[1], {
    name: 'Tokyo',
    longitude: 139.6917,
    latitude: 35.6895,
    temperatureC: null,
  })
})

test('incomplete responses are rejected instead of shifting city temperatures', () => {
  assert.throws(
    () =>
      parseCityTemperatures(
        [{ current: { temperature_2m: 29.4 } }, { current: {} }],
        points,
      ),
    /Incomplete/,
  )
})

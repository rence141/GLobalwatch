import { test } from 'node:test'
import assert from 'node:assert/strict'
import { gridPoints, parseWeatherGrid, weatherValue } from '../src/data/globeWeather.ts'

const bounds = { west: 116, east: 128, south: 4, north: 22 }
const times = Array.from({ length: 49 }, (_, i) => new Date(Date.UTC(2026, 11, 1, i)).toISOString().slice(0, 16))
function fixture() {
  return Array.from({ length: 60 }, () => ({ hourly: {
    time: times, temperature_2m: times.map(() => 25), wind_speed_10m: times.map(() => 20),
    wind_direction_10m: times.map(() => 90), rain: times.map((_, i) => i === 0 ? 999 : 1),
    showers: times.map(() => 2), weather_code: times.map(() => 95),
    wave_height: times.map(() => null),
  } }))
}
test('native forecast samples stay inside a dateline-crossing view', () => {
  const points = gridPoints({ west: 170, east: -170, south: -20, north: 20 })
  assert.equal(points.length, 60)
  assert.ok(points.every(p => Math.abs(p.longitude) >= 170 && Math.abs(p.latitude) <= 20))
})
test('rain accumulation covers exactly the following 24 hours, with missing values preserved', () => {
  const data = fixture()
  const grid = parseWeatherGrid(data, bounds, false, 123)
  assert.equal(grid.retrievedAt, 123)
  assert.equal(weatherValue(grid.cells[0], 'rain24', 0), 72)
  assert.equal(weatherValue(grid.cells[0], 'rain24', 24), 72)
  data[0].hourly.rain[20] = null
  const missing = parseWeatherGrid(data, bounds, false)
  assert.equal(weatherValue(missing.cells[0], 'rain24', 0), null)
})
test('unknown wind/waves and misaligned source times never become zero-valued weather', () => {
  const data = fixture()
  data[0].hourly.wind_speed_10m[0] = null
  data[1].hourly.time = times.map((t, i) => i === 0 ? '2026-12-01T01:00' : t)
  const grid = parseWeatherGrid(data, bounds, false)
  assert.equal(weatherValue(grid.cells[0], 'wind', 0), null)
  assert.equal(weatherValue(grid.cells[1], 'temperature', 0), null)
  assert.equal(weatherValue(grid.cells[0], 'waves', 0), null)
  assert.equal(weatherValue(grid.cells[2], 'temperature', 0), 25)
})
test('thunderstorms use only source WMO thunderstorm codes, with null kept unknown', () => {
  const grid = parseWeatherGrid(fixture(), bounds, false)
  for (const code of [95, 96, 99]) {
    grid.cells[0].values.weather_code[0] = code
    assert.equal(weatherValue(grid.cells[0], 'thunderstorms', 0), 1)
  }
  grid.cells[0].values.weather_code[0] = 65
  assert.equal(weatherValue(grid.cells[0], 'thunderstorms', 0), 0)
  grid.cells[0].values.weather_code[0] = null
  assert.equal(weatherValue(grid.cells[0], 'thunderstorms', 0), null)
})
test('incomplete grids, invalid time axes and absent marine coverage fail explicitly', () => {
  assert.throws(() => parseWeatherGrid(fixture().slice(1), bounds, false), /Incomplete/)
  const data = fixture(); data[0].hourly.time = ['invalid']
  assert.throws(() => parseWeatherGrid(data, bounds, false), /valid times/)
  assert.throws(() => parseWeatherGrid(fixture(), bounds, true), /No forecast coverage/)
})

import type { Bounds } from './area'

export const forecastLayers = ['wind', 'temperature', 'waves', 'rain24', 'thunderstorms'] as const
export type ForecastLayer = (typeof forecastLayers)[number]
export const forecastLayerNames: Record<ForecastLayer, string> = {
  wind: 'Winds · 10 m', temperature: 'Temperature · 2 m', waves: 'Significant wave height',
  rain24: 'Rain accumulation · next 24 h', thunderstorms: 'Thunderstorms · forecast',
}
export interface WeatherCell {
  longitude: number; latitude: number
  values: Record<string, (number | null)[]>
}
export interface WeatherGrid {
  bounds: Bounds; columns: number; rows: number; times: number[]
  cells: WeatherCell[]; retrievedAt: number; marine: boolean
}
export const finite = (v: unknown): number | null => typeof v === 'number' && Number.isFinite(v) ? v : null
const record = (v: unknown): Record<string, unknown> => v && typeof v === 'object' ? v as Record<string, unknown> : {}

export function gridPoints(bounds: Bounds, columns = 10, rows = 6) {
  const width = (bounds.east - bounds.west + 360) % 360 || 360
  return Array.from({ length: columns * rows }, (_, i) => ({
    longitude: ((bounds.west + (i % columns + 0.5) * width / columns + 540) % 360) - 180,
    latitude: bounds.south + (Math.floor(i / columns) + 0.5) * (bounds.north - bounds.south) / rows,
  }))
}

export function parseWeatherGrid(data: unknown, bounds: Bounds, marine: boolean, now = Date.now()): WeatherGrid {
  const records = Array.isArray(data) ? data : [data]
  const points = gridPoints(bounds)
  if (records.length !== points.length) throw new Error('Incomplete forecast grid')
  const first = record(record(records[0]).hourly)
  const rawTimes = Array.isArray(first.time) ? first.time : []
  const times = rawTimes.map(t => typeof t === 'string' ? Date.parse(`${t}Z`) : NaN)
  if (times.length < 49 || times.some((t, i) => !Number.isFinite(t) || (i > 0 && t - times[i - 1] !== 3600_000))) throw new Error('Missing forecast valid times')
  const fields = marine ? ['wave_height'] : ['temperature_2m', 'wind_speed_10m', 'wind_direction_10m', 'rain', 'showers', 'weather_code']
  const cells = records.map((entry, i) => {
    const hourly = record(record(entry).hourly)
    const sourceTimes = Array.isArray(hourly.time) ? hourly.time : []
    const aligned = sourceTimes.length === times.length && sourceTimes.every((time, j) => time === rawTimes[j])
    const values: WeatherCell['values'] = {}
    for (const field of fields) {
      const source = Array.isArray(hourly[field]) ? hourly[field] : []
      values[field] = times.map((_, j) => aligned ? finite(source[j]) : null)
    }
    return { ...points[i], values }
  })
  if (!cells.some(cell => Object.values(cell.values).some(values => values.some(value => value !== null))))
    throw new Error('No forecast coverage in this view')
  return { bounds, columns: 10, rows: 6, times, cells, retrievedAt: now, marine }
}

export function weatherValue(cell: WeatherCell, layer: ForecastLayer, index: number): number | null {
  const read = (field: string, i = index) => cell.values[field]?.[i] ?? null
  if (layer === 'rain24') {
    let sum = 0
    for (let i = index + 1; i <= index + 24; i++) {
      const rain = read('rain', i), showers = read('showers', i)
      if (rain === null || showers === null || rain < 0 || showers < 0) return null
      sum += rain + showers
    }
    return sum
  }
  if (layer === 'thunderstorms') {
    const code = read('weather_code')
    return code === null ? null : [95, 96, 99].includes(code) ? 1 : 0
  }
  const value = read(layer === 'wind' ? 'wind_speed_10m' : layer === 'waves' ? 'wave_height' : 'temperature_2m')
  return value !== null && layer !== 'temperature' && value < 0 ? null : value
}

export async function fetchWeatherGrid(bounds: Bounds, marine: boolean, signal: AbortSignal): Promise<WeatherGrid> {
  const points = gridPoints(bounds)
  const params = new URLSearchParams({
    latitude: points.map(p => p.latitude.toFixed(3)).join(','),
    longitude: points.map(p => p.longitude.toFixed(3)).join(','),
    hourly: marine ? 'wave_height' : 'temperature_2m,wind_speed_10m,wind_direction_10m,rain,showers,weather_code',
    timezone: 'UTC', forecast_hours: '49', cell_selection: 'nearest',
    ...(marine ? {} : { wind_speed_unit: 'kmh', temperature_unit: 'celsius', precipitation_unit: 'mm' }),
  })
  const response = await fetch(`https://${marine ? 'marine-api' : 'api'}.open-meteo.com/v1/${marine ? 'marine' : 'forecast'}?${params}`, { signal })
  if (!response.ok) throw new Error(`Weather source unavailable (${response.status})`)
  return parseWeatherGrid(await response.json(), bounds, marine)
}

/** Discrete forecast-cell palette. Null values stay transparent, never zero-filled. */
export function weatherColor(layer: ForecastLayer, value: number): string {
  const stops = layer === 'temperature' ? [-20, 0, 15, 25, 35, 45]
    : layer === 'waves' ? [0, 1, 2, 4, 6, 10]
      : layer === 'rain24' ? [0, 1, 10, 30, 60, 100] : [0, 10, 25, 40, 60, 100]
  const colors = ['#4169c1', '#22b9d1', '#42bd8b', '#e1ce52', '#ed9041', '#ce4764']
  if (layer === 'thunderstorms') return value > 0 ? '#ec9546' : '#398190'
  let i = 0
  while (i < stops.length - 1 && value >= stops[i + 1]) i++
  return colors[i]
}

/**
 * Open-Meteo numerical weather forecast — free, no API key, global coverage.
 * Model output (best-match global model), not an official PAGASA forecast or
 * warning product.
 */

export interface ForecastCurrent {
  time: string | null
  temperatureC: number | null
  apparentC: number | null
  humidity: number | null
  weatherCode: number | null
  windKmh: number | null
  windDirection: number | null
  precipitationMm: number | null
}

export interface ForecastDay {
  date: string
  weatherCode: number | null
  tempMaxC: number | null
  tempMinC: number | null
  precipitationMm: number | null
  windMaxKmh: number | null
}

export interface WeatherForecast {
  latitude: number
  longitude: number
  timezone: string
  current: ForecastCurrent | null
  days: ForecastDay[]
}

const finite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value)
const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
const num = (value: unknown): number | null => (finite(value) ? value : null)
const str = (value: unknown): string | null =>
  typeof value === 'string' && value ? value : null

/** WMO weather interpretation codes → short labels. */
export function weatherLabel(code: number | null): string {
  if (code === null) return 'Unknown'
  if (code === 0) return 'Clear sky'
  if (code <= 2) return 'Partly cloudy'
  if (code === 3) return 'Overcast'
  if (code <= 48) return 'Fog'
  if (code <= 55) return 'Drizzle'
  if (code <= 57) return 'Freezing drizzle'
  if (code <= 65) return 'Rain'
  if (code <= 67) return 'Freezing rain'
  if (code <= 77) return 'Snow'
  if (code <= 82) return 'Rain showers'
  if (code <= 86) return 'Snow showers'
  if (code <= 99) return 'Thunderstorm'
  return 'Unknown'
}

const COMPASS = [
  'N',
  'NNE',
  'NE',
  'ENE',
  'E',
  'ESE',
  'SE',
  'SSE',
  'S',
  'SSW',
  'SW',
  'WSW',
  'W',
  'WNW',
  'NW',
  'NNW',
]
export function compass(degrees: number | null): string {
  if (degrees === null) return '—'
  return COMPASS[Math.round(degrees / 22.5) % 16]
}

export async function fetchForecast(
  latitude: number,
  longitude: number,
  fetcher: typeof fetch = fetch,
): Promise<WeatherForecast> {
  const params = new URLSearchParams({
    latitude: latitude.toFixed(4),
    longitude: longitude.toFixed(4),
    current:
      'temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,wind_direction_10m,precipitation',
    daily:
      'weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,wind_speed_10m_max',
    timezone: 'auto',
    forecast_days: '7',
  })
  const response = await fetcher(
    `https://api.open-meteo.com/v1/forecast?${params}`,
    { signal: AbortSignal.timeout(15_000) },
  )
  if (!response.ok)
    throw new Error(`Forecast request failed (${response.status})`)
  const data = record(await response.json())
  const current = record(data.current)
  const daily = record(data.daily)
  const times = Array.isArray(daily.time) ? daily.time : []
  const pick = (key: string, index: number) => {
    const values = daily[key]
    return Array.isArray(values) ? values[index] : undefined
  }
  const days: ForecastDay[] = times
    .map((time, index) => ({
      date: String(time).slice(0, 10),
      weatherCode: num(pick('weather_code', index)),
      tempMaxC: num(pick('temperature_2m_max', index)),
      tempMinC: num(pick('temperature_2m_min', index)),
      precipitationMm: num(pick('precipitation_sum', index)),
      windMaxKmh: num(pick('wind_speed_10m_max', index)),
    }))
    .filter((day) => /^\d{4}-\d{2}-\d{2}$/.test(day.date))
  return {
    latitude,
    longitude,
    timezone: str(data.timezone) ?? 'UTC',
    current: {
      time: str(current.time),
      temperatureC: num(current.temperature_2m),
      apparentC: num(current.apparent_temperature),
      humidity: num(current.relative_humidity_2m),
      weatherCode: num(current.weather_code),
      windKmh: num(current.wind_speed_10m),
      windDirection: num(current.wind_direction_10m),
      precipitationMm: num(current.precipitation),
    },
    days,
  }
}

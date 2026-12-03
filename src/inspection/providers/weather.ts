import { weatherLabel } from '../../data/forecast'
import { cached, fetchJson, throwIfAborted } from '../cache'
import { compass, formatNumber, formatShortDate, formatUtc } from '../geo'
import type {
  DailyChart,
  InspectionCard,
  InspectionPoint,
  WeatherSnapshot,
} from '../types'

const TTL_MS = 10 * 60_000

const finite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value)
const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
const num = (value: unknown): number | null => (finite(value) ? value : null)
const text = (value: unknown): string | null =>
  typeof value === 'string' && value ? value : null
const timeIso = (value: unknown): string | null => {
  if (finite(value)) return new Date(value * 1000).toISOString()
  if (typeof value === 'string' && Number.isFinite(Date.parse(value)))
    return new Date(value).toISOString()
  return null
}

function normalize(value: unknown): WeatherSnapshot {
  const data = record(value)
  const current = record(data.current)
  const daily = record(data.daily)
  const times = Array.isArray(daily.time) ? daily.time : []
  const pick = (key: string, index: number) => {
    const values = daily[key]
    return Array.isArray(values) ? values[index] : undefined
  }
  return {
    time: timeIso(current.time),
    temperatureC: num(current.temperature_2m),
    apparentC: num(current.apparent_temperature),
    humidity: num(current.relative_humidity_2m),
    weatherCode: num(current.weather_code),
    precipitationMm: num(current.precipitation),
    rainMm: num(current.rain),
    showersMm: num(current.showers),
    cloudCover: num(current.cloud_cover),
    cloudLow: num(current.cloud_cover_low),
    cloudMid: num(current.cloud_cover_mid),
    cloudHigh: num(current.cloud_cover_high),
    pressureHpa: num(current.pressure_msl),
    surfacePressureHpa: num(current.surface_pressure),
    windKmh: num(current.wind_speed_10m),
    windDirection: num(current.wind_direction_10m),
    windGustKmh: num(current.wind_gusts_10m),
    visibilityM: num(current.visibility),
    dewPointC: num(current.dew_point_2m),
    isDay: finite(current.is_day) ? current.is_day > 0 : null,
    daily: times
      .map((time, index) => ({
        date: timeIso(time)?.slice(0, 10) ?? '',
        weatherCode: num(pick('weather_code', index)),
        tempMaxC: num(pick('temperature_2m_max', index)),
        tempMinC: num(pick('temperature_2m_min', index)),
        precipitationMm: num(pick('precipitation_sum', index)),
        precipitationProbability: num(
          pick('precipitation_probability_max', index),
        ),
        windMaxKmh: num(pick('wind_speed_10m_max', index)),
      }))
      .filter((day) => /^\d{4}-\d{2}-\d{2}$/.test(day.date)),
    timezone: text(data.timezone) ?? 'UTC',
    retrievedAt: Date.now(),
    stale: false,
  }
}

export async function loadWeather(
  point: InspectionPoint,
  signal: AbortSignal,
): Promise<{ data: WeatherSnapshot; stale: boolean; retrievedAt: number }> {
  const key = `weather:${point.latitude.toFixed(2)},${point.longitude.toFixed(2)}`
  const result = await cached({
    key,
    ttlMs: TTL_MS,
    signal,
    load: async (requestSignal) => {
      throwIfAborted(requestSignal)
      const params = new URLSearchParams({
        latitude: point.latitude.toFixed(4),
        longitude: point.longitude.toFixed(4),
        current:
          'temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,precipitation,rain,showers,cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,pressure_msl,surface_pressure,wind_speed_10m,wind_direction_10m,wind_gusts_10m,visibility,dew_point_2m,is_day',
        daily:
          'weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_speed_10m_max',
        timezone: 'auto',
        timeformat: 'unixtime',
        forecast_days: '5',
      })
      const value = await fetchJson(
        `https://api.open-meteo.com/v1/forecast?${params}`,
        {
          signal: requestSignal,
          timeoutMs: 12_000,
          headers: { Accept: 'application/json' },
        },
      )
      return normalize(value)
    },
  })
  return {
    data: { ...result.value, stale: result.stale },
    stale: result.stale,
    retrievedAt: result.retrievedAt,
  }
}

function dailyChart(snapshot: WeatherSnapshot): DailyChart | null {
  const days = snapshot.daily.slice(0, 5)
  if (!days.length) return null
  return {
    kind: 'daily',
    label: 'Daily precipitation',
    values: days.map((day) => day.precipitationMm ?? 0),
    labels: days.map((day) =>
      new Date(`${day.date}T00:00:00Z`).toLocaleDateString(undefined, {
        weekday: 'short',
        timeZone: 'UTC',
      }),
    ),
    unit: 'mm',
  }
}

export async function weatherCard(
  point: InspectionPoint,
  signal: AbortSignal,
): Promise<InspectionCard> {
  const { data, stale, retrievedAt } = await loadWeather(point, signal)
  const condition =
    data.weatherCode === null
      ? 'Condition unavailable'
      : weatherLabel(data.weatherCode)
  const title =
    point.label ?? `${point.latitude.toFixed(3)}°, ${point.longitude.toFixed(3)}°`
  const metrics = [
    {
      label: 'Temperature',
      value:
        data.temperatureC === null
          ? 'Unavailable'
          : `${formatNumber(data.temperatureC, 1)}°C`,
      detail:
        data.apparentC === null
          ? condition
          : `${condition} · feels ${formatNumber(data.apparentC, 1)}°C`,
      tone: 'accent' as const,
    },
    {
      label: 'Wind',
      value:
        data.windKmh === null
          ? 'Unavailable'
          : `${formatNumber(data.windKmh, 0)} km/h ${compass(data.windDirection)}`,
      detail:
        data.windGustKmh === null
          ? 'Gusts not supplied'
          : `Gusts ${formatNumber(data.windGustKmh, 0)} km/h`,
    },
    {
      label: 'Precipitation',
      value:
        data.precipitationMm === null
          ? 'Unavailable'
          : `${formatNumber(data.precipitationMm, 1)} mm`,
      detail:
        data.precipitationMm === null
          ? 'Model value not supplied'
          : data.precipitationMm > 0
            ? 'Current model rate'
            : 'No precipitation modelled',
    },
    {
      label: 'Humidity',
      value:
        data.humidity === null
          ? 'Unavailable'
          : `${formatNumber(data.humidity, 0)}%`,
      detail:
        data.dewPointC === null
          ? 'Dew point not supplied'
          : `Dew point ${formatNumber(data.dewPointC, 1)}°C`,
    },
    {
      label: 'Pressure',
      value:
        data.pressureHpa === null
          ? 'Unavailable'
          : `${formatNumber(data.pressureHpa, 0)} hPa`,
      detail: 'Mean sea level',
    },
    {
      label: 'Cloud cover',
      value:
        data.cloudCover === null
          ? 'Unavailable'
          : `${formatNumber(data.cloudCover, 0)}%`,
      detail:
        data.cloudLow === null
          ? 'Model total cloud'
          : `Low ${formatNumber(data.cloudLow, 0)}% · mid ${formatNumber(data.cloudMid, 0)}% · high ${formatNumber(data.cloudHigh, 0)}%`,
    },
  ]
  const days = data.daily.slice(0, 4)
  return {
    mode: 'weather',
    title,
    subtitle: 'Model conditions · Open-Meteo',
    metrics,
    sections: [
      {
        title: 'Atmosphere',
        rows: [
          {
            label: 'Cloud layers',
            value:
              data.cloudLow === null
                ? 'Unavailable'
                : `Low ${formatNumber(data.cloudLow, 0)}% · mid ${formatNumber(data.cloudMid, 0)}% · high ${formatNumber(data.cloudHigh, 0)}%`,
          },
          {
            label: 'Visibility',
            value:
              data.visibilityM === null
                ? 'Unavailable'
                : `${formatNumber(data.visibilityM / 1000, 1)} km`,
          },
          {
            label: 'Dew point',
            value:
              data.dewPointC === null
                ? 'Unavailable'
                : `${formatNumber(data.dewPointC, 1)}°C`,
          },
          {
            label: 'Surface pressure',
            value:
              data.surfacePressureHpa === null
                ? 'Unavailable'
                : `${formatNumber(data.surfacePressureHpa, 0)} hPa`,
          },
          {
            label: 'Daylight',
            value:
              data.isDay === null ? 'Unavailable' : data.isDay ? 'Day' : 'Night',
          },
        ],
      },
      {
        title: 'Next days',
        rows: days.map((day) => ({
          label: formatShortDate(Date.parse(`${day.date}T00:00:00Z`)),
          value:
            day.tempMaxC === null || day.tempMinC === null
              ? 'Temperature unavailable'
              : `${formatNumber(day.tempMaxC, 0)}° / ${formatNumber(day.tempMinC, 0)}°`,
          detail:
            day.precipitationMm === null
              ? 'Precipitation not supplied'
              : `${formatNumber(day.precipitationMm, 1)} mm${
                  day.precipitationProbability === null
                    ? ''
                    : ` · ${formatNumber(day.precipitationProbability, 0)}% chance`
                }`,
        })),
        note: 'Daily values are model forecasts, not observations.',
      },
    ],
    chart: dailyChart(data),
    metadata: [
      { label: 'Provider', value: 'Open-Meteo' },
      { label: 'Product', value: 'Best-match numerical weather forecast' },
      { label: 'Grid', value: 'Interpolated model output (~9 km)' },
      { label: 'Timezone', value: data.timezone },
      { label: 'Model time', value: formatUtc(data.time ? Date.parse(data.time) : null) },
      { label: 'Retrieved', value: formatUtc(retrievedAt) },
    ],
    source: {
      name: 'Open-Meteo numerical weather forecast',
      attribution: 'Open-Meteo.com — CC BY 4.0',
      url: 'https://open-meteo.com/en/docs',
      observedAt: data.time ? Date.parse(data.time) : null,
      observedLabel: data.time
        ? `Model valid ${formatUtc(Date.parse(data.time))}`
        : 'Model time not supplied',
      retrievedAt,
      kind: 'model',
      stale,
      limitations:
        'Numerical model output interpolated to a coarse grid. Not a ground observation, radar measurement, official PAGASA forecast or warning.',
    },
    note: 'Model output can lag or smooth local conditions. Missing values are shown as unavailable, never as safe conditions.',
    status: stale ? 'stale' : 'ready',
    error: '',
  }
}

export async function weatherSupplement(
  point: InspectionPoint,
  signal: AbortSignal,
): Promise<{ summary: string; status: 'ready' | 'stale' | 'error' | 'unavailable' }> {
  try {
    const { data, stale } = await loadWeather(point, signal)
    if (data.temperatureC === null)
      return { summary: 'Temperature unavailable', status: 'unavailable' }
    const condition = weatherLabel(data.weatherCode)
    return {
      summary: `${formatNumber(data.temperatureC, 1)}°C · ${condition} · wind ${formatNumber(data.windKmh, 0)} km/h`,
      status: stale ? 'stale' : 'ready',
    }
  } catch {
    return { summary: 'Weather unavailable', status: 'error' }
  }
}

export interface CityTemperaturePoint {
  name: string
  longitude: number
  latitude: number
}

export interface CityTemperature extends CityTemperaturePoint {
  temperatureC: number | null
}

/** Open-Meteo accepts many coordinates per request; keep URLs comfortably short. */
export const CITY_TEMPERATURE_BATCH = 60

export function cityTemperatureBatches(
  points: readonly CityTemperaturePoint[],
  size = CITY_TEMPERATURE_BATCH,
): CityTemperaturePoint[][] {
  if (!Number.isInteger(size) || size < 1) throw new Error('Invalid batch size')
  const batches: CityTemperaturePoint[][] = []
  for (let i = 0; i < points.length; i += size)
    batches.push(points.slice(i, i + size))
  return batches
}

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' ? (value as Record<string, unknown>) : {}

/** One Open-Meteo record per requested coordinate; missing values stay unknown. */
export function parseCityTemperatures(
  data: unknown,
  points: readonly CityTemperaturePoint[],
): CityTemperature[] {
  const records = Array.isArray(data) ? data : [data]
  if (records.length !== points.length)
    throw new Error('Incomplete city temperature response')
  return points.map((point, index) => {
    const current = record(record(records[index]).current)
    const value = current.temperature_2m
    return {
      ...point,
      temperatureC:
        typeof value === 'number' && Number.isFinite(value) ? value : null,
    }
  })
}

/** Current model temperature in °C for place coordinates, batched by place. */
export async function fetchCityTemperatures(
  points: readonly CityTemperaturePoint[],
  signal: AbortSignal,
): Promise<CityTemperature[]> {
  const result: CityTemperature[] = []
  for (const batch of cityTemperatureBatches(points)) {
    const params = new URLSearchParams({
      latitude: batch.map((point) => point.latitude.toFixed(3)).join(','),
      longitude: batch.map((point) => point.longitude.toFixed(3)).join(','),
      current: 'temperature_2m',
      timezone: 'UTC',
      temperature_unit: 'celsius',
    })
    const response = await fetch(
      `https://api.open-meteo.com/v1/forecast?${params}`,
      { signal },
    )
    if (!response.ok)
      throw new Error(`City temperature request failed (${response.status})`)
    result.push(...parseCityTemperatures(await response.json(), batch))
  }
  return result
}

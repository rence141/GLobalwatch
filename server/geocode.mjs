const NOMINATIM = 'https://nominatim.openstreetmap.org/reverse'
const CACHE_TTL_MS = 7 * 24 * 60 * 60_000
const FAILURE_COOLDOWN_MS = 30_000

const finite = (value) => typeof value === 'number' && Number.isFinite(value)
const text = (value) =>
  typeof value === 'string' && value.trim() ? value.trim().slice(0, 300) : null

function normalize(data, latitude, longitude, retrievedAt) {
  const address =
    data && typeof data.address === 'object' && data.address
      ? data.address
      : {}
  const lat = Number(data?.lat)
  const lon = Number(data?.lon)
  const name =
    text(data?.name) ??
    text(address.road) ??
    text(address.neighbourhood) ??
    text(address.suburb) ??
    text(address.city) ??
    text(address.town) ??
    text(address.village) ??
    text(address.country) ??
    'Selected location'
  return {
    latitude: finite(lat) ? lat : latitude,
    longitude: finite(lon) ? lon : longitude,
    displayName: text(data?.display_name) ?? name,
    name,
    road: text(address.road),
    neighbourhood: text(address.neighbourhood),
    suburb: text(address.suburb),
    city:
      text(address.city) ??
      text(address.town) ??
      text(address.village) ??
      text(address.municipality),
    district: text(address.city_district) ?? text(address.county),
    region: text(address.state) ?? text(address.region),
    postcode: text(address.postcode),
    country: text(address.country),
    countryCode: text(address.country_code)?.toUpperCase() ?? null,
    category: text(data?.category),
    type: text(data?.type),
    placeRank: Number.isFinite(Number(data?.place_rank))
      ? Number(data.place_rank)
      : null,
    osmType: text(data?.osm_type),
    osmId: text(data?.osm_id),
    licence:
      text(data?.licence) ??
      'Data © OpenStreetMap contributors, ODbL 1.0',
    attribution: '© OpenStreetMap contributors',
    retrievedAt,
    stale: false,
  }
}

/** Fixed-source, cached reverse geocoder. The caller never supplies an upstream URL. */
export function createGeocodeService({
  fetcher = fetch,
  now = Date.now,
  ttlMs = CACHE_TTL_MS,
  timeoutMs = 8_000,
} = {}) {
  const cache = new Map()
  const pending = new Map()
  const failures = new Map()
  let lastRequest = 0
  let queue = Promise.resolve()

  function schedule(task) {
    const run = queue.then(async () => {
      // Nominatim asks public clients to stay at or below one request/second.
      const wait = Math.max(0, 1_100 - (Date.now() - lastRequest))
      if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait))
      lastRequest = Date.now()
      return task()
    })
    queue = run.catch(() => undefined)
    return run
  }

  return {
    async get(latitude, longitude) {
      if (
        !Number.isFinite(latitude) ||
        !Number.isFinite(longitude) ||
        Math.abs(latitude) > 90 ||
        Math.abs(longitude) > 180
      )
        throw new Error('Invalid coordinate')
      const key = `${latitude.toFixed(5)},${longitude.toFixed(5)}`
      const previous = cache.get(key)
      if (previous && now() - previous.retrievedAt < ttlMs)
        return { ...previous, stale: false }
      if (pending.has(key)) return pending.get(key)
      if ((failures.get(key) ?? 0) > now()) {
        if (previous) return { ...previous, stale: true }
        throw new Error('Reverse geocoding temporarily unavailable')
      }
      const request = schedule(async () => {
        try {
          const url = `${NOMINATIM}?format=jsonv2&lat=${latitude.toFixed(
            5,
          )}&lon=${longitude.toFixed(5)}&zoom=18&addressdetails=1&accept-language=en`
          const response = await fetcher(url, {
            signal: AbortSignal.timeout(timeoutMs),
            headers: {
              Accept: 'application/json',
              'User-Agent':
                'GlobalWatch/0.1 (situated geographic inspection prototype)',
            },
          })
          if (!response.ok) throw new Error('Geocoder request failed')
          const data = await response.json()
          const result = normalize(data, latitude, longitude, now())
          cache.set(key, result)
          failures.delete(key)
          return result
        } catch {
          failures.set(key, now() + FAILURE_COOLDOWN_MS)
          if (previous) return { ...previous, stale: true }
          throw new Error('Reverse geocoding temporarily unavailable')
        } finally {
          pending.delete(key)
        }
      })
      pending.set(key, request)
      return request
    },
  }
}

export function createGeocodeHandler(service = createGeocodeService()) {
  return async (request, response) => {
    const url = new URL(request.url, 'http://localhost')
    if (url.pathname !== '/api/inspection/geocode') return false
    response.setHeader('Content-Type', 'application/json; charset=utf-8')
    response.setHeader('X-Content-Type-Options', 'nosniff')
    if (request.method !== 'GET') {
      response.statusCode = 405
      response.end(JSON.stringify({ error: 'Use GET.' }))
      return true
    }
    const latitude = Number(url.searchParams.get('lat'))
    const longitude = Number(url.searchParams.get('lon'))
    if (
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      Math.abs(latitude) > 90 ||
      Math.abs(longitude) > 180
    ) {
      response.statusCode = 400
      response.end(
        JSON.stringify({
          error: 'Provide finite lat and lon query parameters.',
        }),
      )
      return true
    }
    try {
      const result = await service.get(latitude, longitude)
      response.setHeader('Cache-Control', 'no-store')
      response.end(JSON.stringify(result))
    } catch {
      response.statusCode = 502
      response.end(
        JSON.stringify({
          error:
            'Reverse geocoding unavailable. The selected coordinates remain valid.',
        }),
      )
    }
    return true
  }
}

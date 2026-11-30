/**
 * Fixed upstream gateway for adsb.lol — api.adsb.lol does not send CORS
 * headers, so browsers must go through this same-origin proxy. The upstream
 * host is hardcoded; callers cannot steer requests to arbitrary URLs.
 */
export function createFlightHandler({
  fetcher = fetch,
  timeoutMs = 12_000,
  maxBytes = 8_000_000,
} = {}) {
  return async (request, response) => {
    const url = new URL(request.url, 'http://localhost')
    if (!url.pathname.startsWith('/api/flights/')) return false
    response.setHeader('Content-Type', 'application/json; charset=utf-8')
    response.setHeader('X-Content-Type-Options', 'nosniff')
    const match =
      /^\/api\/flights\/lat\/(-?\d+(?:\.\d+)?)\/lon\/(-?\d+(?:\.\d+)?)\/dist\/(\d{1,4})$/.exec(
        url.pathname,
      )
    if (request.method !== 'GET' || !match) {
      response.statusCode = request.method === 'GET' ? 400 : 405
      response.end(
        JSON.stringify({ error: 'Use GET /api/flights/lat/{lat}/lon/{lon}/dist/{nm}' }),
      )
      return true
    }
    const lat = Number(match[1]),
      lon = Number(match[2]),
      dist = Number(match[3])
    if (
      Math.abs(lat) > 90 ||
      Math.abs(lon) > 180 ||
      dist < 1 ||
      dist > 1000
    ) {
      response.statusCode = 400
      response.end(JSON.stringify({ error: 'Coordinates out of range' }))
      return true
    }
    try {
      const upstream = await fetcher(
        `https://api.adsb.lol/v2/lat/${lat}/lon/${lon}/dist/${dist}`,
        {
          signal: AbortSignal.timeout(timeoutMs),
          headers: { Accept: 'application/json' },
        },
      )
      if (!upstream.ok) throw new Error('Upstream request failed')
      const length = Number(upstream.headers.get('content-length') ?? 0)
      if (length > maxBytes) throw new Error('Upstream response too large')
      const body = await upstream.text()
      if (body.length > maxBytes) throw new Error('Upstream response too large')
      JSON.parse(body) // validate before relaying
      response.setHeader('Cache-Control', 'no-store')
      response.end(body)
    } catch {
      response.statusCode = 502
      response.end(
        JSON.stringify({
          error: 'ADS-B source unavailable. Current positions are unknown.',
        }),
      )
    }
    return true
  }
}

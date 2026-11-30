export const gdacsTypes = ['FL', 'TC', 'VO']

/** Fixed public-source gateway: no caller-controlled upstream URLs or credentials. */
export function createGDACSService({
  fetcher = fetch,
  now = Date.now,
  ttlMs = 120_000,
  timeoutMs = 10_000,
} = {}) {
  const cache = new Map(),
    pending = new Map(),
    failures = new Map()
  const envelope = (entry, stale) => ({
    provider: 'GDACS',
    retrievedAt: entry.retrievedAt,
    stale,
    data: entry.data,
  })
  return {
    async get(type) {
      if (!gdacsTypes.includes(type)) throw new Error('Unsupported hazard type')
      const previous = cache.get(type)
      if (previous && now() - previous.retrievedAt < ttlMs)
        return envelope(previous, false)
      if (failures.get(type) > now()) {
        if (previous) return envelope(previous, true)
        throw new Error('GDACS temporarily unavailable')
      }
      if (pending.has(type)) return pending.get(type)
      const request = Promise.resolve().then(async () => {
        try {
          const response = await fetcher(
            `https://www.gdacs.org/gdacsapi/api/events/geteventlist/map?eventtype=${type}`,
            {
              signal: AbortSignal.timeout(timeoutMs),
              headers: { Accept: 'application/json' },
            },
          )
          if (!response.ok) throw new Error('Upstream request failed')
          const reader = response.body.getReader()
          const parts = []
          let size = 0
          try {
            while (true) {
              const { done, value } = await reader.read()
              if (done) break
              size += value.byteLength
              if (size > 2_000_000)
                throw new Error('Upstream response exceeded size limit')
              parts.push(Buffer.from(value))
            }
          } finally {
            await reader.cancel().catch(() => {})
          }
          const data = JSON.parse(Buffer.concat(parts).toString('utf8'))
          if (
            data?.type !== 'FeatureCollection' ||
            !Array.isArray(data.features)
          )
            throw new Error('Invalid upstream feed')
          const entry = { data, retrievedAt: now() }
          cache.set(type, entry)
          failures.delete(type)
          return envelope(entry, false)
        } catch {
          failures.set(type, now() + 15_000)
          if (previous) return envelope(previous, true)
          throw new Error('GDACS temporarily unavailable')
        } finally {
          pending.delete(type)
        }
      })
      pending.set(type, request)
      return request
    },
  }
}

export function createHazardHandler(service = createGDACSService()) {
  return async (request, response) => {
    const url = new URL(request.url, 'http://localhost')
    if (!url.pathname.startsWith('/api/hazards/')) return false
    const match = /^\/api\/hazards\/gdacs\/(FL|TC|VO)$/.exec(url.pathname)
    response.setHeader('Content-Type', 'application/json; charset=utf-8')
    response.setHeader('X-Content-Type-Options', 'nosniff')
    if (request.method !== 'GET' || !match) {
      response.statusCode = request.method === 'GET' ? 400 : 405
      response.end(
        JSON.stringify({
          error: 'Use GET with a supported hazard type: FL, TC or VO.',
        }),
      )
      return true
    }
    try {
      const result = await service.get(match[1])
      response.setHeader('Cache-Control', 'no-store')
      response.end(JSON.stringify(result))
    } catch {
      response.statusCode = 502
      response.end(
        JSON.stringify({
          error:
            'GDACS source unavailable. Current hazard coverage is unknown.',
        }),
      )
    }
    return true
  }
}

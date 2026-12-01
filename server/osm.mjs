const OSM_MAP = 'https://api.openstreetmap.org/api/0.6/map'
const CACHE_TTL_MS = 24 * 60 * 60_000
const FAILURE_COOLDOWN_MS = 60_000
const MAX_BYTES = 2_500_000

const finite = (value) => typeof value === 'number' && Number.isFinite(value)
const text = (value) =>
  typeof value === 'string' && value.trim() ? value.trim().slice(0, 160) : null

function decodeXml(value) {
  return value
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) =>
      String.fromCodePoint(Number.parseInt(hex, 16)),
    )
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
}

function attributes(source) {
  const result = {}
  const regex = /([a-zA-Z0-9_:-]+)="([^"]*)"/g
  let match
  while ((match = regex.exec(source))) {
    result[match[1]] = decodeXml(match[2])
  }
  return result
}

function tagsFrom(body) {
  const tags = {}
  const regex = /<tag\b([^>]*)\/?>/g
  let match
  while ((match = regex.exec(body))) {
    const values = attributes(match[1])
    if (values.k) tags[values.k] = values.v ?? ''
  }
  return tags
}

function classify(tags) {
  const facilityKind =
    tags.amenity ??
    tags.shop ??
    tags.tourism ??
    tags.leisure ??
    tags.healthcare ??
    tags.public_transport ??
    tags.office
  return {
    highRoad: tags.highway,
    building: tags.building,
    facilityKind,
    landUse: tags.landuse ?? tags.natural,
    name:
      text(tags.name) ??
      text(tags['name:en']) ??
      text(tags.ref) ??
      text(tags.operator),
  }
}

function parseOsm(xml) {
  const roads = []
  const buildings = []
  const facilities = []
  const landUse = []
  const seenRoads = new Set()
  const seenFacilities = new Set()
  const seenLandUse = new Set()
  let sourceUpdatedAt = null
  let elementCount = 0

  const regex = /<(way|node)\b([^>]*)>([\s\S]*?)<\/\1>/g
  let match
  while ((match = regex.exec(xml))) {
    elementCount++
    const open = attributes(match[2])
    const tags = tagsFrom(match[3])
    if (open.timestamp) {
      const time = Date.parse(open.timestamp)
      if (Number.isFinite(time))
        sourceUpdatedAt = Math.max(sourceUpdatedAt ?? 0, time)
    }
    const item = classify(tags)
    if (item.highRoad) {
      const label = item.name ?? text(tags.ref) ?? 'Unnamed road'
      const key = `${item.highRoad}:${label}`
      if (!seenRoads.has(key)) {
        seenRoads.add(key)
        roads.push({ name: label, kind: item.highRoad })
      }
    }
    if (item.building) {
      buildings.push({
        name: item.name,
        kind: text(tags.building),
      })
    }
    if (item.facilityKind) {
      const label = item.name ?? item.facilityKind
      const key = `${item.facilityKind}:${label}`
      if (!seenFacilities.has(key)) {
        seenFacilities.add(key)
        facilities.push({
          name: label,
          kind: item.facilityKind,
          category: text(tags.amenity) ? 'amenity' : 'facility',
          building: Boolean(item.building),
        })
      }
    }
    if (item.landUse) {
      const label = item.landUse
      const key = `${label}:${item.name ?? ''}`
      if (!seenLandUse.has(key)) {
        seenLandUse.add(key)
        landUse.push({ type: label, name: item.name })
      }
    }
    if (elementCount > 20_000) break
  }

  return {
    roads: roads.slice(0, 20),
    roadCount: roads.length,
    buildings: buildings.slice(0, 20),
    buildingCount: buildings.length,
    facilities: facilities.slice(0, 30),
    facilityCount: facilities.length,
    landUse: landUse.slice(0, 20),
    landUseCount: landUse.length,
    elementCount,
    sourceUpdatedAt,
    attribution: '© OpenStreetMap contributors',
    licence: 'ODbL 1.0',
    source: 'OpenStreetMap API 0.6',
  }
}

async function readLimited(response, limit) {
  const reader = response.body.getReader()
  const parts = []
  let size = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > limit) {
        await reader.cancel().catch(() => {})
        throw new Error('OSM response exceeded the inspection size limit')
      }
      parts.push(Buffer.from(value))
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
  return Buffer.concat(parts).toString('utf8')
}

export function createOsmService({
  fetcher = fetch,
  now = Date.now,
  ttlMs = CACHE_TTL_MS,
  timeoutMs = 10_000,
} = {}) {
  const cache = new Map()
  const pending = new Map()
  const failures = new Map()

  return {
    async get(latitude, longitude, radius = 180) {
      if (
        !Number.isFinite(latitude) ||
        !Number.isFinite(longitude) ||
        Math.abs(latitude) > 85 ||
        Math.abs(longitude) > 180
      )
        throw new Error('Invalid coordinate')
      const boundedRadius = Math.min(300, Math.max(60, Number(radius) || 180))
      const key = `${latitude.toFixed(3)},${longitude.toFixed(
        3,
      )},${boundedRadius}`
      const previous = cache.get(key)
      if (previous && now() - previous.retrievedAt < ttlMs)
        return { ...previous, stale: false }
      if (pending.has(key)) return pending.get(key)
      if ((failures.get(key) ?? 0) > now()) {
        if (previous) return { ...previous, stale: true }
        throw new Error('OpenStreetMap inspection temporarily unavailable')
      }
      const request = Promise.resolve().then(async () => {
        try {
          const halfLat = boundedRadius / 111_320
          const halfLon =
            boundedRadius /
            (111_320 * Math.max(0.2, Math.cos((latitude * Math.PI) / 180)))
          const bbox = [
            Math.max(-180, longitude - halfLon),
            Math.max(-85, latitude - halfLat),
            Math.min(180, longitude + halfLon),
            Math.min(85, latitude + halfLat),
          ]
            .map((value) => value.toFixed(6))
            .join(',')
          const response = await fetcher(`${OSM_MAP}?bbox=${bbox}`, {
            signal: AbortSignal.timeout(timeoutMs),
            headers: {
              Accept: 'application/xml',
              'User-Agent':
                'GlobalWatch/0.1 (situated geographic inspection prototype)',
            },
          })
          if (!response.ok) throw new Error('OpenStreetMap request failed')
          const xml = await readLimited(response, MAX_BYTES)
          const parsed = parseOsm(xml)
          const entry = {
            ...parsed,
            radiusMeters: boundedRadius,
            retrievedAt: now(),
            stale: false,
          }
          cache.set(key, entry)
          failures.delete(key)
          return entry
        } catch {
          failures.set(key, now() + FAILURE_COOLDOWN_MS)
          if (previous) return { ...previous, stale: true }
          throw new Error('OpenStreetMap inspection temporarily unavailable')
        } finally {
          pending.delete(key)
        }
      })
      pending.set(key, request)
      return request
    },
  }
}

export function createOsmHandler(service = createOsmService()) {
  return async (request, response) => {
    const url = new URL(request.url, 'http://localhost')
    if (url.pathname !== '/api/inspection/osm') return false
    response.setHeader('Content-Type', 'application/json; charset=utf-8')
    response.setHeader('X-Content-Type-Options', 'nosniff')
    if (request.method !== 'GET') {
      response.statusCode = 405
      response.end(JSON.stringify({ error: 'Use GET.' }))
      return true
    }
    const latitude = Number(url.searchParams.get('lat'))
    const longitude = Number(url.searchParams.get('lon'))
    const radius = Number(url.searchParams.get('radius') ?? 180)
    if (
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      Math.abs(latitude) > 85 ||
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
      const result = await service.get(latitude, longitude, radius)
      response.setHeader('Cache-Control', 'no-store')
      response.end(JSON.stringify(result))
    } catch {
      response.statusCode = 502
      response.end(
        JSON.stringify({
          error:
            'OpenStreetMap local features unavailable. Administrative location may still be available.',
        }),
      )
    }
    return true
  }
}

import { cached, fetchJson, throwIfAborted } from '../cache'
import { formatDistance, formatUtc, haversineKm } from '../geo'
import { useEarthquakeStore } from '../../store/earthquakeStore'
import type {
  InspectionCard,
  InspectionPoint,
  SeismicEvent,
  SeismicSummary,
} from '../types'

const TTL_MS = 10 * 60_000
const RADIUS_KM = 500
const WINDOW_DAYS = 30
const MIN_MAGNITUDE = 2.5

const finite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value)
const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
const text = (value: unknown): string | null =>
  typeof value === 'string' && value ? value : null

function hasProduct(products: Record<string, unknown>, key: string): boolean {
  const value = products[key]
  return Array.isArray(value) && value.length > 0
}

function parseEvents(value: unknown, point: InspectionPoint): SeismicEvent[] {
  const data = record(value)
  if (!Array.isArray(data.features)) throw new Error('USGS returned no events')
  const events: SeismicEvent[] = []
  const ids = new Set<string>()
  for (const raw of data.features) {
    const feature = record(raw)
    const properties = record(feature.properties)
    const geometry = record(feature.geometry)
    const coordinates = geometry.coordinates
    const id = text(feature.id)
    if (
      !id ||
      ids.has(id) ||
      geometry.type !== 'Point' ||
      !Array.isArray(coordinates) ||
      !finite(coordinates[0]) ||
      !finite(coordinates[1])
    )
      continue
    const occurredAt = finite(properties.time) ? properties.time : null
    if (occurredAt === null) continue
    const products = record(properties.products)
    ids.add(id)
    events.push({
      id,
      magnitude: finite(properties.mag) ? properties.mag : null,
      place: text(properties.place) ?? 'Location not supplied',
      occurredAt,
      updatedAt: finite(properties.updated) ? properties.updated : null,
      depthKm: finite(coordinates[2]) ? coordinates[2] : null,
      distanceKm: haversineKm(point, {
        longitude: coordinates[0],
        latitude: coordinates[1],
      }),
      review: text(properties.status) ?? 'not supplied',
      eventType: text(properties.type) ?? 'not supplied',
      url: text(properties.url),
      mmi: finite(properties.mmi) ? properties.mmi : null,
      cdi: finite(properties.cdi) ? properties.cdi : null,
      felt: finite(properties.felt) ? properties.felt : null,
      alert: text(properties.alert),
      tsunami: properties.tsunami === 1 || properties.tsunami === true,
      shakeMap: hasProduct(products, 'shakemap'),
      dyfi: hasProduct(products, 'dyfi'),
      groundFailure: hasProduct(products, 'ground_failure'),
    })
  }
  return events.sort((a, b) => a.distanceKm - b.distanceKm)
}

function retainedSnapshot(point: InspectionPoint): SeismicSummary | null {
  const store = useEarthquakeStore.getState()
  if (!store.enabled || !store.snapshot) return null
  const cutoff = Date.now() - WINDOW_DAYS * 86_400_000
  const events: SeismicEvent[] = store.snapshot.reports
    .filter((report) => report.occurredAt >= cutoff)
    .map((report) => ({
      id: report.id,
      magnitude: report.magnitude,
      place: report.place,
      occurredAt: report.occurredAt,
      updatedAt: report.updatedAt,
      depthKm: report.depthKm,
      distanceKm: haversineKm(point, report),
      review: report.review,
      eventType: report.eventType,
      url: report.url,
      mmi: null,
      cdi: null,
      felt: null,
      alert: null,
      tsunami: false,
      shakeMap: false,
      dyfi: false,
      groundFailure: false,
    }))
    .filter((event) => event.distanceKm <= RADIUS_KM)
    .sort((a, b) => a.distanceKm - b.distanceKm)
  return {
    events,
    nearest: events[0] ?? null,
    radiusKm: RADIUS_KM,
    windowDays: WINDOW_DAYS,
    minMagnitude: MIN_MAGNITUDE,
    retrievedAt: store.retrievedAt ?? Date.now(),
    stale: true,
    source: 'retained-snapshot',
  }
}

export async function loadSeismic(
  point: InspectionPoint,
  signal: AbortSignal,
): Promise<{ data: SeismicSummary; stale: boolean; retrievedAt: number }> {
  const key = `seismic:${point.latitude.toFixed(2)},${point.longitude.toFixed(2)}`
  try {
    const result = await cached({
      key,
      ttlMs: TTL_MS,
      signal,
      load: async (requestSignal) => {
        throwIfAborted(requestSignal)
        const start = new Date(
          Date.now() - WINDOW_DAYS * 86_400_000,
        ).toISOString()
        const params = new URLSearchParams({
          format: 'geojson',
          latitude: point.latitude.toFixed(4),
          longitude: point.longitude.toFixed(4),
          maxradiuskm: String(RADIUS_KM),
          starttime: start,
          minmagnitude: String(MIN_MAGNITUDE),
          orderby: 'time',
          limit: '100',
        })
        const value = await fetchJson(
          `https://earthquake.usgs.gov/fdsnws/event/1/query?${params}`,
          {
            signal: requestSignal,
            timeoutMs: 12_000,
            headers: { Accept: 'application/json' },
          },
        )
        const events = parseEvents(value, point)
        return {
          events,
          nearest: events[0] ?? null,
          radiusKm: RADIUS_KM,
          windowDays: WINDOW_DAYS,
          minMagnitude: MIN_MAGNITUDE,
          retrievedAt: Date.now(),
          stale: false,
          source: 'query' as const,
        }
      },
    })
    return {
      data: { ...result.value, stale: result.stale },
      stale: result.stale,
      retrievedAt: result.retrievedAt,
    }
  } catch (error) {
    const retained = retainedSnapshot(point)
    if (retained) return { data: retained, stale: true, retrievedAt: retained.retrievedAt }
    throw error
  }
}

function eventRows(events: SeismicEvent[]) {
  return events.slice(0, 4).map((event) => ({
    label: `M ${event.magnitude === null ? '?' : event.magnitude.toFixed(1)}`,
    value: event.place,
    detail: `${formatDistance(event.distanceKm)} away · ${
      event.depthKm === null ? 'depth unknown' : `${event.depthKm.toFixed(1)} km deep`
    } · ${formatUtc(event.occurredAt)}`,
  }))
}

function shakingRows(event: SeismicEvent | null) {
  if (!event)
    return [
      { label: 'Shaking', value: 'No nearby event in catalog' },
      { label: 'Products', value: 'Unavailable' },
    ]
  return [
    {
      label: 'Modified Mercalli',
      value: event.mmi === null ? 'Not supplied' : `MMI ${event.mmi.toFixed(1)}`,
    },
    {
      label: 'Community intensity',
      value: event.cdi === null ? 'Not supplied' : `CDI ${event.cdi.toFixed(1)}`,
    },
    {
      label: 'Felt reports',
      value: event.felt === null ? 'Not supplied' : `${event.felt} reports`,
    },
    {
      label: 'PAGER alert',
      value: event.alert ? event.alert.toUpperCase() : 'Not assigned',
    },
    {
      label: 'Tsunami flag',
      value: event.tsunami ? 'Flagged by source' : 'Not flagged',
    },
    {
      label: 'Shaking products',
      value: [
        event.shakeMap ? 'ShakeMap' : null,
        event.dyfi ? 'DYFI' : null,
        event.groundFailure ? 'Ground failure' : null,
      ]
        .filter(Boolean)
        .join(' · ') || 'None supplied',
    },
  ]
}

export async function seismicCard(
  point: InspectionPoint,
  signal: AbortSignal,
): Promise<InspectionCard> {
  const { data, stale } = await loadSeismic(point, signal)
  const nearest = data.nearest
  const largest = data.events.reduce<SeismicEvent | null>((best, event) => {
    if (event.magnitude === null) return best
    if (!best || best.magnitude === null || event.magnitude > best.magnitude)
      return event
    return best
  }, null)
  return {
    mode: 'seismic',
    title: 'Seismic activity',
    subtitle: `USGS catalog · ${data.radiusKm} km radius · ${data.windowDays} days`,
    metrics: [
      {
        label: 'Nearest event',
        value: nearest
          ? `M ${nearest.magnitude === null ? '?' : nearest.magnitude.toFixed(1)}`
          : 'None in catalog',
        detail: nearest
          ? `${formatDistance(nearest.distanceKm)} away`
          : `No M${data.minMagnitude}+ events within ${data.radiusKm} km`,
        tone: nearest ? 'warn' : 'good',
      },
      {
        label: 'Epicenter distance',
        value: nearest ? formatDistance(nearest.distanceKm) : 'Unavailable',
        detail: nearest ? nearest.place : 'No nearby catalog event',
      },
      {
        label: 'Depth',
        value:
          nearest?.depthKm === null || !nearest
            ? 'Unavailable'
            : `${nearest.depthKm.toFixed(1)} km`,
        detail: nearest ? formatUtc(nearest.occurredAt) : 'No nearby event',
      },
      {
        label: 'Events in window',
        value: data.events.length.toLocaleString(),
        detail: largest
          ? `Largest M ${largest.magnitude?.toFixed(1) ?? '?'}`
          : `M${data.minMagnitude}+ catalog`,
      },
    ],
    sections: [
      {
        title: 'Nearby events',
        rows: eventRows(data.events),
        note: data.events.length
          ? 'Sorted by epicenter distance from the inspected point.'
          : `No M${data.minMagnitude}+ events within ${data.radiusKm} km in the last ${data.windowDays} days. Catalog absence is not proof that no earthquake occurred.`,
      },
      {
        title: 'Shaking & impact products',
        rows: shakingRows(nearest),
        note: 'MMI, CDI, felt reports and ShakeMap products describe source-model or community-reported shaking, not local damage observations.',
      },
    ],
    chart: null,
    metadata: [
      { label: 'Catalog', value: 'USGS/NEIC FDSN event service' },
      { label: 'Query radius', value: `${data.radiusKm} km` },
      { label: 'Window', value: `${data.windowDays} days` },
      { label: 'Minimum magnitude', value: `M${data.minMagnitude}` },
      {
        label: 'Source mode',
        value:
          data.source === 'retained-snapshot'
            ? 'Retained map snapshot (query unavailable)'
            : 'Live catalog query',
      },
      { label: 'Retrieved', value: formatUtc(data.retrievedAt) },
    ],
    source: {
      name: 'USGS/NEIC FDSN earthquake catalog',
      attribution: 'U.S. Geological Survey (USGS) / NEIC',
      url: 'https://earthquake.usgs.gov/fdsnws/event/1/',
      observedAt: nearest?.occurredAt ?? null,
      observedLabel: nearest
        ? `Nearest event ${formatUtc(nearest.occurredAt)}`
        : 'No nearby event in the query window',
      retrievedAt: data.retrievedAt,
      kind: 'observed',
      stale,
      limitations:
        'Catalog completeness varies by magnitude, location and review status. Automatic solutions may be revised. Not a tsunami warning or PHIVOLCS bulletin.',
    },
    note:
      data.source === 'retained-snapshot'
        ? 'Live USGS query failed; this card uses the retained map snapshot, which may be incomplete or outdated.'
        : 'USGS catalog events only. No event shown does not mean the area is seismically safe.',
    status: stale ? 'stale' : 'ready',
    error: '',
  }
}

export async function seismicSupplement(
  point: InspectionPoint,
  signal: AbortSignal,
): Promise<{ summary: string; status: 'ready' | 'stale' | 'error' }> {
  try {
    const { data, stale } = await loadSeismic(point, signal)
    const nearest = data.nearest
    return {
      summary: nearest
        ? `M ${nearest.magnitude?.toFixed(1) ?? '?'} · ${formatDistance(nearest.distanceKm)} away`
        : `No M${data.minMagnitude}+ events within ${data.radiusKm} km`,
      status: stale ? 'stale' : 'ready',
    }
  } catch {
    return { summary: 'Seismic catalog unavailable', status: 'error' }
  }
}

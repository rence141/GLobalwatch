import { formatCoord, formatDistance, formatUtc } from '../geo'
import type {
  GeocodeResult,
  InspectionCard,
  InspectionPoint,
  OsmSummary,
  ReferencePlace,
} from '../types'
import { loadGeocode } from './location'
import { loadOsm } from './osm'
import { loadReferencePlaces } from './referencePlaces'

function adminLabel(place: GeocodeResult | null): string {
  if (!place) return 'Unavailable'
  return (
    [place.city, place.district, place.region, place.country]
      .filter((value): value is string => Boolean(value))
      .join(', ') || 'No administrative names supplied'
  )
}

function placeRows(place: GeocodeResult | null, point: InspectionPoint) {
  if (!place)
    return [
      { label: 'Coordinates', value: formatCoord(point.latitude, point.longitude) },
      { label: 'Administrative location', value: 'Reverse geocoder unavailable' },
    ]
  return [
    { label: 'Place', value: place.name },
    { label: 'Road', value: place.road ?? 'Not supplied' },
    {
      label: 'Neighbourhood',
      value: place.neighbourhood ?? place.suburb ?? 'Not supplied',
    },
    { label: 'City / district', value: place.city ?? place.district ?? 'Not supplied' },
    { label: 'Region', value: place.region ?? 'Not supplied' },
    { label: 'Postcode', value: place.postcode ?? 'Not supplied' },
    { label: 'Country', value: place.country ?? 'Not supplied' },
    {
      label: 'Coordinates',
      value: formatCoord(point.latitude, point.longitude),
    },
  ]
}

function osmRows(osm: OsmSummary | null) {
  if (!osm)
    return [
      { label: 'Roads', value: 'Unavailable' },
      { label: 'Buildings', value: 'Unavailable' },
      { label: 'Facilities', value: 'Unavailable' },
    ]
  return [
    {
      label: 'Roads',
      value: osm.roadCount
        ? `${osm.roadCount.toLocaleString()} mapped · ${osm.roads
            .slice(0, 3)
            .map((road) => road.name)
            .join(', ')}`
        : 'None mapped within 180 m',
    },
    {
      label: 'Buildings',
      value: osm.buildingCount
        ? `${osm.buildingCount.toLocaleString()} mapped within 180 m`
        : 'None mapped within 180 m',
    },
    {
      label: 'Land use',
      value: osm.landUse.length
        ? osm.landUse
            .slice(0, 3)
            .map((entry) => entry.name ?? entry.type)
            .join(', ')
        : 'Not mapped within 180 m',
    },
    {
      label: 'Facilities',
      value: osm.facilityCount
        ? `${osm.facilityCount.toLocaleString()} mapped`
        : 'None mapped within 180 m',
    },
  ]
}

function facilityRows(osm: OsmSummary | null) {
  if (!osm) return [{ label: 'Facilities', value: 'Unavailable' }]
  if (!osm.facilities.length)
    return [{ label: 'Facilities', value: 'None mapped within 180 m' }]
  return osm.facilities.slice(0, 5).map((facility) => ({
    label: facility.kind,
    value: facility.name,
    detail: facility.building ? 'Mapped building' : undefined,
  }))
}

function referenceRows(places: ReferencePlace[]) {
  if (!places.length)
    return [{ label: 'Reference places', value: 'None within search radius' }]
  return places.map((place) => ({
    label:
      place.kind === 'city'
        ? 'City'
        : place.kind === 'airport'
          ? 'Airport'
          : 'Seaport',
    value: place.name,
    detail: `${formatDistance(place.distanceKm)} away · bundled reference`,
  }))
}

export async function streetCard(
  point: InspectionPoint,
  signal: AbortSignal,
): Promise<InspectionCard> {
  const [geocodeResult, osmResult, referenceResult] = await Promise.allSettled([
    loadGeocode(point, signal),
    loadOsm(point, signal, 180),
    loadReferencePlaces(point, signal),
  ])
  const geocode =
    geocodeResult.status === 'fulfilled' ? geocodeResult.value.data : null
  const osm = osmResult.status === 'fulfilled' ? osmResult.value.data : null
  const references =
    referenceResult.status === 'fulfilled' ? referenceResult.value : []
  const stale =
    (geocodeResult.status === 'fulfilled' && geocodeResult.value.stale) ||
    (osmResult.status === 'fulfilled' && osmResult.value.stale)
  const anyData = Boolean(geocode || osm || references.length)
  const errors = [
    geocodeResult.status === 'rejected' ? 'reverse geocoding' : null,
    osmResult.status === 'rejected' ? 'OpenStreetMap features' : null,
  ].filter(Boolean)
  const title = geocode?.name ?? point.label ?? 'Street & places'
  const admin = adminLabel(geocode)
  const facilitySummary = osm?.facilities.length
    ? osm.facilities
        .slice(0, 2)
        .map((facility) => facility.name)
        .join(', ')
    : osm
      ? 'None mapped nearby'
      : 'Unavailable'
  return {
    mode: 'street',
    title,
    subtitle: 'Administrative location, roads and local features',
    metrics: [
      {
        label: 'Location',
        value: geocode?.name ?? 'Unavailable',
        detail: admin,
        tone: 'accent',
      },
      {
        label: 'Roads nearby',
        value: osm ? osm.roadCount.toLocaleString() : 'Unavailable',
        detail: osm?.roads[0]?.name ?? 'Within 180 m',
      },
      {
        label: 'Buildings nearby',
        value: osm ? osm.buildingCount.toLocaleString() : 'Unavailable',
        detail: 'OpenStreetMap footprints',
      },
      {
        label: 'Nearby facilities',
        value: osm ? osm.facilityCount.toLocaleString() : 'Unavailable',
        detail: facilitySummary,
      },
    ],
    sections: [
      {
        title: 'Administrative location',
        rows: placeRows(geocode, point),
        note: geocode
          ? `${geocode.attribution} · ${geocode.licence}. Reverse-geocoded names are not official administrative boundaries.`
          : 'Reverse geocoder unavailable. Coordinates remain valid; no address is inferred.',
      },
      {
        title: 'Roads, buildings & land use',
        rows: osmRows(osm),
        note: osm
          ? `${osm.attribution} · ${osm.licence}. Mapped features only; absence does not mean no road or building exists.`
          : 'OpenStreetMap local feature query unavailable. No roads or buildings are inferred.',
      },
      {
        title: 'Mapped facilities',
        rows: facilityRows(osm),
        note: 'Facility names come from OpenStreetMap tags and are not verified operational status.',
      },
      {
        title: 'Reference places',
        rows: referenceRows(references),
        note: 'Bundled Natural Earth reference points, not live facilities or administrative seats.',
      },
    ],
    chart: null,
    metadata: [
      { label: 'Reverse geocoder', value: 'Nominatim / OpenStreetMap' },
      { label: 'Local features', value: 'OpenStreetMap API 0.6 · 180 m radius' },
      {
        label: 'OSM source timestamp',
        value: osm?.sourceUpdatedAt
          ? formatUtc(osm.sourceUpdatedAt)
          : 'Not supplied',
      },
      {
        label: 'Geocoder retrieved',
        value: geocode ? formatUtc(geocode.retrievedAt) : 'Unavailable',
      },
      {
        label: 'OSM retrieved',
        value: osm ? formatUtc(osm.retrievedAt) : 'Unavailable',
      },
      {
        label: 'Unavailable sources',
        value: errors.length ? errors.join(', ') : 'None',
      },
    ],
    source: {
      name: 'OpenStreetMap / Nominatim reference data',
      attribution: '© OpenStreetMap contributors',
      url: 'https://www.openstreetmap.org/copyright',
      observedAt: osm?.sourceUpdatedAt ?? null,
      observedLabel: osm?.sourceUpdatedAt
        ? `OSM feature timestamp ${formatUtc(osm.sourceUpdatedAt)}`
        : 'OSM source timestamp not supplied',
      retrievedAt: osm?.retrievedAt ?? geocode?.retrievedAt ?? Date.now(),
      kind: 'reference',
      stale,
      limitations:
        'Crowd-sourced reference data. Not an official address registry, cadastral boundary, emergency facility list or street-level accuracy claim.',
    },
    note: anyData
      ? 'OpenStreetMap reference data can be incomplete or outdated. Official local names and facility status should be verified with the responsible authority.'
      : 'Street-level reference data is unavailable for this coordinate. No location details are fabricated.',
    status: anyData ? (stale ? 'stale' : 'ready') : 'unavailable',
    error: anyData ? '' : errors.join(', ') || 'Street-level data unavailable',
  }
}

export async function streetSupplement(
  point: InspectionPoint,
  signal: AbortSignal,
): Promise<{ summary: string; status: 'ready' | 'stale' | 'error' }> {
  try {
    const geocode = await loadGeocode(point, signal)
    return {
      summary: geocode.data.city ?? geocode.data.region ?? geocode.data.name,
      status: geocode.stale ? 'stale' : 'ready',
    }
  } catch {
    return { summary: 'Location name unavailable', status: 'error' }
  }
}

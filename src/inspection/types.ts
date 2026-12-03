export type InspectionMode =
  | 'satellite'
  | 'clouds'
  | 'terrain'
  | 'street'
  | 'flood'
  | 'weather'
  | 'seismic'

export type InspectionStatus =
  | 'loading'
  | 'ready'
  | 'stale'
  | 'unavailable'
  | 'error'

export type InformationKind =
  | 'observed'
  | 'model'
  | 'forecast'
  | 'reference'
  | 'estimated'
  | 'reported'

export interface InspectionPoint {
  longitude: number
  latitude: number
  height: number | null
  /** Optional label supplied by a picked city/airport/port marker. */
  label?: string
}

export interface Metric {
  label: string
  value: string
  detail?: string
  tone?: 'default' | 'accent' | 'warn' | 'good' | 'muted'
}

export interface InfoRow {
  label: string
  value: string
  detail?: string
}

export interface InfoSection {
  title: string
  rows: InfoRow[]
  note?: string
}

export interface ElevationChart {
  kind: 'elevation'
  values: number[]
  unit: 'm'
  startLabel: string
  endLabel: string
  min: number
  max: number
}

export interface RiverChart {
  kind: 'river'
  values: number[]
  labels: string[]
  unit: 'm³/s'
}

export interface DailyChart {
  kind: 'daily'
  label: string
  values: number[]
  labels: string[]
  unit: string
}

export type InspectionChart = ElevationChart | RiverChart | DailyChart

export interface SourceInfo {
  name: string
  attribution: string
  url: string | null
  observedAt: number | null
  observedLabel: string
  retrievedAt: number | null
  kind: InformationKind
  stale: boolean
  limitations: string
}

export interface InspectionCard {
  mode: InspectionMode
  title: string
  subtitle: string
  metrics: Metric[]
  sections: InfoSection[]
  chart: InspectionChart | null
  metadata: InfoRow[]
  source: SourceInfo
  note: string
  status: InspectionStatus
  error: string
}

export interface Supplement {
  mode: InspectionMode
  title: string
  summary: string
  status: InspectionStatus
}

export interface GeocodeResult {
  latitude: number
  longitude: number
  displayName: string
  name: string
  road: string | null
  neighbourhood: string | null
  suburb: string | null
  city: string | null
  district: string | null
  region: string | null
  postcode: string | null
  country: string | null
  countryCode: string | null
  category: string | null
  type: string | null
  placeRank: number | null
  osmType: string | null
  osmId: string | null
  licence: string
  attribution: string
  retrievedAt: number
  stale: boolean
}

export interface OsmPlace {
  name: string
  kind: string
  category?: string
  building?: boolean
}

export interface OsmSummary {
  roads: { name: string; kind: string }[]
  roadCount: number
  buildings: { name: string | null; kind: string | null }[]
  buildingCount: number
  facilities: OsmPlace[]
  facilityCount: number
  landUse: { type: string; name: string | null }[]
  landUseCount: number
  elementCount: number
  sourceUpdatedAt: number | null
  attribution: string
  licence: string
  source: string
  radiusMeters: number
  retrievedAt: number
  stale: boolean
}

export interface WeatherSnapshot {
  time: string | null
  temperatureC: number | null
  apparentC: number | null
  humidity: number | null
  weatherCode: number | null
  precipitationMm: number | null
  rainMm: number | null
  showersMm: number | null
  cloudCover: number | null
  cloudLow: number | null
  cloudMid: number | null
  cloudHigh: number | null
  pressureHpa: number | null
  surfacePressureHpa: number | null
  windKmh: number | null
  windDirection: number | null
  windGustKmh: number | null
  visibilityM: number | null
  dewPointC: number | null
  isDay: boolean | null
  daily: {
    date: string
    weatherCode: number | null
    tempMaxC: number | null
    tempMinC: number | null
    precipitationMm: number | null
    precipitationProbability: number | null
    windMaxKmh: number | null
  }[]
  timezone: string
  retrievedAt: number
  stale: boolean
}

export interface SeismicEvent {
  id: string
  magnitude: number | null
  place: string
  occurredAt: number
  updatedAt: number | null
  depthKm: number | null
  distanceKm: number
  review: string
  eventType: string
  url: string | null
  mmi: number | null
  cdi: number | null
  felt: number | null
  alert: string | null
  tsunami: boolean
  shakeMap: boolean
  dyfi: boolean
  groundFailure: boolean
}

export interface SeismicSummary {
  events: SeismicEvent[]
  nearest: SeismicEvent | null
  radiusKm: number
  windowDays: number
  minMagnitude: number
  retrievedAt: number
  stale: boolean
  source: 'query' | 'retained-snapshot'
}

export interface FloodPixel {
  value: number | null
  likelihood: number | null
  water: number | null
  observed: boolean
  noObservation: boolean
}

export interface FloodSceneSummary {
  id: string
  datetime: number
  bounds: { west: number; south: number; east: number; north: number }
  resolutionM: number | null
  pixel: FloodPixel
}

export interface RiverForecastDay {
  date: string
  discharge: number | null
  mean: number | null
  median: number | null
  max: number | null
  min: number | null
}

export interface FloodSummary {
  scene: FloodSceneSummary | null
  scenesConsidered: number
  river: {
    latitude: number
    longitude: number
    days: RiverForecastDay[]
    retrievedAt: number
    stale: boolean
  } | null
  retrievedAt: number
  stale: boolean
}

export interface TerrainSample {
  longitude: number
  latitude: number
  height: number
}

export interface TerrainSummary {
  elevationM: number
  slopeDeg: number
  aspectDeg: number | null
  aspectLabel: string
  profile: TerrainSample[]
  profileStartLabel: string
  profileEndLabel: string
  profileLengthKm: number
  sampleSpacingM: number
  minProfileM: number
  maxProfileM: number
  provider: string
  retrievedAt: number
  stale: boolean
}

export interface ImageryDescriptor {
  id: string
  label: string
  provider: string
  organization: string
  instrument: string
  attribution: string
  url: string | null
  sourceUrl: string | null
  observedAt: number | null
  observedLabel: string
  resolution: string
  nativeResolution: string
  kind: InformationKind
  acquisition: string
  limitations: string
  metadata: InfoRow[]
}

export interface ReferencePlace {
  kind: 'city' | 'airport' | 'port'
  name: string
  longitude: number
  latitude: number
  distanceKm: number
}

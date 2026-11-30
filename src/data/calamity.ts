/**
 * Standardized calamity monitoring types, 6-tier visual signal classification,
 * information-type distinctions, and camera-altitude zoom tiers.
 *
 * Visual signal levels are internal application categories only and never
 * replace or auto-convert official PAGASA, PHIVOLCS, or agency warnings.
 */

export type CalamityType =
  | 'earthquake'
  | 'cyclone'
  | 'flood'
  | 'volcano'
  | 'landslide'
  | 'tsunami'
  | 'storm_surge'
  | 'severe_storm'
  | 'wildfire'

export type InformationType =
  | 'observed'
  | 'forecast'
  | 'simulated'
  | 'historical'
  | 'susceptibility'
  | 'unverified_report'
  | 'verified_incident'
  | 'unknown'

export type VisualSignalLevel =
  | 'unknown'
  | 'information'
  | 'advisory'
  | 'elevated'
  | 'severe'
  | 'critical'

export type ZoomTier =
  | 'global'
  | 'national'
  | 'provincial'
  | 'city'
  | 'barangay'
  | 'street'

export interface SignalStyle {
  level: VisualSignalLevel
  label: string
  color: string
  textColor: string
  pattern: 'dashed' | 'solid' | 'hatched' | 'dotted'
  symbol: string
  meaning: string
}

export const SIGNAL_CLASSIFICATIONS: Record<VisualSignalLevel, SignalStyle> = {
  unknown: {
    level: 'unknown',
    label: 'Unknown',
    color: '#94a3b8',
    textColor: '#e2e8f0',
    pattern: 'dotted',
    symbol: '?',
    meaning: 'Insufficient or unavailable information',
  },
  information: {
    level: 'information',
    label: 'Information',
    color: '#38bdf8',
    textColor: '#e0f2fe',
    pattern: 'solid',
    symbol: 'i',
    meaning: 'Environmental observation',
  },
  advisory: {
    level: 'advisory',
    label: 'Advisory',
    color: '#facc15',
    textColor: '#fef9c3',
    pattern: 'dashed',
    symbol: '!',
    meaning: 'Conditions requiring monitoring',
  },
  elevated: {
    level: 'elevated',
    label: 'Elevated',
    color: '#fb923c',
    textColor: '#ffedd5',
    pattern: 'hatched',
    symbol: '▲',
    meaning: 'Potentially hazardous conditions',
  },
  severe: {
    level: 'severe',
    label: 'Severe',
    color: '#ef4444',
    textColor: '#fee2e2',
    pattern: 'solid',
    symbol: '■',
    meaning: 'Verified severe hazard or warning',
  },
  critical: {
    level: 'critical',
    label: 'Critical',
    color: '#c084fc',
    textColor: '#f3e8ff',
    pattern: 'solid',
    symbol: '◆',
    meaning: 'Verified extreme hazard or emergency',
  },
}

export const INFORMATION_TYPE_LABELS: Record<
  InformationType,
  { label: string; styleNote: string }
> = {
  observed: {
    label: 'Observed',
    styleNote: 'Direct instrument or satellite observation',
  },
  forecast: {
    label: 'Forecast',
    styleNote: 'Model or agency projection; dashed boundary',
  },
  simulated: {
    label: 'Simulated',
    styleNote: 'Scenario output; not confirmed ongoing impact',
  },
  historical: {
    label: 'Historical',
    styleNote: 'Past recorded event or track segment',
  },
  susceptibility: {
    label: 'Susceptibility',
    styleNote: 'Static terrain hazard potential; not an active event',
  },
  unverified_report: {
    label: 'Unverified report',
    styleNote: 'Automated or preliminary detection pending review',
  },
  verified_incident: {
    label: 'Verified incident',
    styleNote: 'Reviewed or agency-confirmed event',
  },
  unknown: {
    label: 'Unknown',
    styleNote: 'Verification or origin metadata not supplied',
  },
}

export const CALAMITY_LABELS: Record<CalamityType, string> = {
  earthquake: 'Earthquake',
  cyclone: 'Tropical Cyclone',
  flood: 'Flood',
  volcano: 'Volcanic Activity',
  landslide: 'Landslide',
  tsunami: 'Tsunami',
  storm_surge: 'Storm Surge',
  severe_storm: 'Severe Storm',
  wildfire: 'Wildfire / Thermal Anomaly',
}

export const ZOOM_TIER_INFO: Record<
  ZoomTier,
  { label: string; detailSummary: string; minMagnitudeGlobalFilter: number }
> = {
  global: {
    label: 'Global',
    detailSummary: 'Major calamities, cyclones & M4.5+ earthquakes',
    minMagnitudeGlobalFilter: 4.5,
  },
  national: {
    label: 'National',
    detailSummary: 'National hazard footprints & M2.5+ seismic activity',
    minMagnitudeGlobalFilter: 2.5,
  },
  provincial: {
    label: 'Provincial',
    detailSummary: 'Regional polygons, ShakeMap contours & rainfall overlays',
    minMagnitudeGlobalFilter: 0,
  },
  city: {
    label: 'City / Municipality',
    detailSummary: 'Detailed contours, tracks & facility discovery',
    minMagnitudeGlobalFilter: 0,
  },
  barangay: {
    label: 'Barangay',
    detailSummary: 'Local hazard exposure & nearby emergency facilities',
    minMagnitudeGlobalFilter: 0,
  },
  street: {
    label: 'Street / Building',
    detailSummary: 'Street-level facility inspection (no artificial precision)',
    minMagnitudeGlobalFilter: 0,
  },
}

export function zoomTierFromAltitude(altitudeMeters: number): ZoomTier {
  if (!Number.isFinite(altitudeMeters) || altitudeMeters > 3_500_000) {
    return 'global'
  }
  if (altitudeMeters > 700_000) return 'national'
  if (altitudeMeters > 150_000) return 'provincial'
  if (altitudeMeters > 30_000) return 'city'
  if (altitudeMeters > 6_000) return 'barangay'
  return 'street'
}

export interface CalamityMeasurement {
  label: string
  value: string
}

export interface NormalizedCalamityEvent {
  id: string
  calamityType: CalamityType
  informationType: InformationType
  signalLevel: VisualSignalLevel
  officialClassification: string | null
  title: string
  longitude: number
  latitude: number
  depthKm: number | null
  locationText: string
  observedAt: number | null
  retrievedAt: number | null
  provider: string
  verificationStatus: string
  coverageNote: string
  measurements: CalamityMeasurement[]
  url: string | null
  advisoryNotice: string
}

/**
 * Explicit documented rule mapping GDACS alert levels to application visual
 * signals. Preserves the raw official string separately and never treats
 * missing/Green alerts as proof of safety.
 */
export function signalFromGdacsAlert(
  alertLevel: string | null,
): VisualSignalLevel {
  if (!alertLevel) return 'unknown'
  const normalized = alertLevel.trim().toLowerCase()
  if (normalized === 'red') return 'severe'
  if (normalized === 'orange') return 'elevated'
  if (normalized === 'green') return 'advisory'
  return 'unknown'
}

/**
 * Documented visualization rule for USGS earthquake magnitudes.
 * Magnitude alone is not a damage confirmation or official PHIVOLCS intensity.
 */
export function signalFromMagnitude(
  magnitude: number | null,
): VisualSignalLevel {
  if (magnitude === null || !Number.isFinite(magnitude)) return 'unknown'
  if (magnitude >= 7.0) return 'critical'
  if (magnitude >= 6.0) return 'severe'
  if (magnitude >= 5.0) return 'elevated'
  if (magnitude >= 4.0) return 'advisory'
  return 'information'
}

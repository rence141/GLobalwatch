import { useMapStore } from '../store/mapStore'
import { useWeatherStore } from '../store/weatherStore'
import { useGlobeWeatherStore } from '../store/globeWeatherStore'
import type { InspectionMode } from './types'

export interface ModeDefinition {
  label: string
  short: string
  accent: string
  description: string
}

export const INSPECTION_MODES: Record<InspectionMode, ModeDefinition> = {
  satellite: {
    label: 'Satellite imagery',
    short: 'Satellite',
    accent: '#38bdf8',
    description: 'Imagery metadata, acquisition, resolution and land cover',
  },
  clouds: {
    label: 'Satellite clouds',
    short: 'Clouds',
    accent: '#a5b4fc',
    description: 'Cloud imagery snapshot, instrument and atmosphere',
  },
  terrain: {
    label: 'Terrain & elevation',
    short: 'Terrain',
    accent: '#84cc16',
    description: 'Elevation, slope, aspect and elevation profile',
  },
  street: {
    label: 'Street & places',
    short: 'Street',
    accent: '#fbbf24',
    description: 'Administrative location, roads, buildings and facilities',
  },
  flood: {
    label: 'Flood observation',
    short: 'Flood',
    accent: '#3b82f6',
    description: 'Observed flood extent, confidence and river forecast',
  },
  weather: {
    label: 'Weather conditions',
    short: 'Weather',
    accent: '#22d3ee',
    description: 'Temperature, precipitation, wind, humidity and pressure',
  },
  seismic: {
    label: 'Seismic activity',
    short: 'Seismic',
    accent: '#f97316',
    description: 'Nearby earthquakes, distance, depth and shaking products',
  },
}

export const INSPECTION_MODE_ORDER: InspectionMode[] = [
  'street',
  'satellite',
  'clouds',
  'terrain',
  'flood',
  'weather',
  'seismic',
]

/**
 * The basemap and enabled analytical layers decide the initial inspection
 * context. Seismic is available as an explicit analysis tab because earthquake
 * reports are a default-on layer and must not replace street context.
 */
export function autoInspectionMode(): InspectionMode {
  const map = useMapStore.getState()
  const weather = useWeatherStore.getState()
  const globeWeather = useGlobeWeatherStore.getState()
  if (map.imagery === 'gfm') return 'flood'
  if (map.imagery === 'satellite') return 'satellite'
  if (map.imagery === 'clouds') return 'clouds'
  if (map.imagery === 'thermal' || map.imagery === 'precipitation')
    return 'weather'
  if (weather.layers.thermal || weather.layers.precipitation)
    return 'weather'
  if (weather.layers.clouds) return 'clouds'
  if (globeWeather.layer) return 'weather'
  if (map.terrain && map.imagery === 'street') return 'terrain'
  return 'street'
}

export function enabledSupplementModes(primary: InspectionMode): InspectionMode[] {
  const map = useMapStore.getState()
  const weather = useWeatherStore.getState()
  const globeWeather = useGlobeWeatherStore.getState()
  const modes: InspectionMode[] = []
  if (primary !== 'seismic') modes.push('seismic')
  if (
    primary !== 'weather' &&
    (Object.values(weather.layers).some(Boolean) || globeWeather.layer)
  )
    modes.push('weather')
  if (primary !== 'terrain' && map.terrain) modes.push('terrain')
  return modes
}

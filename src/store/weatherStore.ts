import { create } from 'zustand'

export const weatherLayers = [
  'clouds',
  'thermal',
  'precipitation',
] as const
export type WeatherLayer = (typeof weatherLayers)[number]
export const weatherLayerNames: Record<WeatherLayer, string> = {
  clouds: 'Satellite clouds · VIIRS true color',
  thermal: 'Thermal · VIIRS Band I5',
  precipitation: 'Precipitation · NASA IMERG',
}

interface WeatherState {
  layers: Record<WeatherLayer, boolean>
  toggle: (id: WeatherLayer) => void
  select: (id: WeatherLayer | null) => void
}

const KEY = 'globalwatch.weather.layers'
function load(): Record<WeatherLayer, boolean> {
  const defaults: Record<WeatherLayer, boolean> = {
    // Observation composites have incomplete coverage and must be opt-in.
    // Stacking both on startup hides the selected basemap and its polar caps.
    clouds: false,
    thermal: false,
    precipitation: false,
  }
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    for (const id of weatherLayers)
      if (typeof raw[id] === 'boolean') defaults[id] = raw[id]
  } catch {
    /* Defaults remain usable. */
  }
  return defaults
}

function persist(layers: Record<WeatherLayer, boolean>) {
  try {
    localStorage.setItem(KEY, JSON.stringify(layers))
  } catch {
    /* Session preference is still usable. */
  }
}

export const useWeatherStore = create<WeatherState>((set, get) => ({
  layers: load(),
  toggle: (id) => {
    const layers = { ...get().layers, [id]: !get().layers[id] }
    set({ layers })
    persist(layers)
  },
  select: (id) => {
    const layers = Object.fromEntries(
      weatherLayers.map((layer) => [layer, layer === id]),
    ) as Record<WeatherLayer, boolean>
    set({ layers })
    persist(layers)
  },
}))

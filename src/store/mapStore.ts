import { create } from 'zustand'
import { weatherLayers, useWeatherStore, type WeatherLayer } from './weatherStore'
import { useGfmStore } from './gfmStore'
import { useGlobeWeatherStore } from './globeWeatherStore'

export const overlayNames = {
  borders: 'International borders',
  territories: 'National territories',
  eez: 'International EEZ reference',
  airports: 'Airports',
  ports: 'Seaports',
  cities: 'Cities',
  provinces: 'Province boundaries + temperature',
} as const
export type Overlay = keyof typeof overlayNames
export type LayerStatus = 'idle' | 'loading' | 'ready' | 'error'
interface MapState {
  imagery: 'street' | 'satellite' | 'gfm' | WeatherLayer
  mode: '3d' | '2d'
  terrain: boolean
  overlays: Record<Overlay, boolean>
  status: Partial<Record<Overlay | 'terrain' | 'satellite', LayerStatus>>
  setImagery: (value: MapState['imagery']) => void
  setMode: (value: MapState['mode']) => void
  toggleTerrain: () => void
  toggleOverlay: (id: Overlay) => void
  setStatus: (id: Overlay | 'terrain' | 'satellite', value: LayerStatus) => void
}
const defaults = {
  imagery: 'street' as const,
  mode: '3d' as const,
  terrain: false,
  overlays: {
    borders: false,
    territories: false,
    eez: false,
    airports: false,
    ports: false,
    cities: false,
    provinces: false,
  },
}
function load(): Partial<
  Pick<MapState, 'imagery' | 'mode' | 'terrain' | 'overlays'>
> {
  try {
    const raw = JSON.parse(localStorage.getItem('globalwatch.map') ?? '{}')
    return {
      imagery:
        raw.imagery === 'satellite' ||
        raw.imagery === 'gfm' ||
        (weatherLayers as readonly string[]).includes(raw.imagery)
          ? raw.imagery
          : 'street',
      mode: raw.mode === '2d' ? '2d' : '3d',
      terrain: raw.terrain === true,
      overlays: Object.fromEntries(
        Object.entries(defaults.overlays).map(([id, value]) => [
          id,
          typeof raw.overlays?.[id] === 'boolean' ? raw.overlays[id] : value,
        ]),
      ) as typeof defaults.overlays,
    }
  } catch {
    return {}
  }
}
export const useMapStore = create<MapState>((set, get) => {
  const initial = { ...defaults, ...load() }
  // The selected map is authoritative on reload too. Older sessions could
  // retain several opaque weather composites while the dropdown said Street.
  useWeatherStore.getState().select(
    (weatherLayers as readonly string[]).includes(initial.imagery)
      ? (initial.imagery as WeatherLayer)
      : null,
  )
  const update = (value: Partial<MapState>) => {
    set(value)
    const { imagery, mode, terrain, overlays } = get()
    try {
      localStorage.setItem(
        'globalwatch.map',
        JSON.stringify({ imagery, mode, terrain, overlays }),
      )
    } catch {
      /* Storage may be unavailable. */
    }
  }
  return {
    ...initial,
    status: {},
    setImagery: (imagery) => {
      update({ imagery })
      // The base-map dropdown owns weather selection: Street/Satellite clear
      // weather overlays; a weather option enables only that layer.
      const weatherId = (weatherLayers as readonly string[]).includes(imagery)
        ? (imagery as WeatherLayer)
        : null
      useWeatherStore.getState().select(weatherId)
      if (weatherId || imagery === 'gfm') useGlobeWeatherStore.getState().setLayer(null)
      // The base-map dropdown also owns the GFM flood overlay.
      const gfm = useGfmStore.getState()
      if (imagery === 'gfm') {
        if (!gfm.enabled) gfm.connect()
      } else if (gfm.enabled) gfm.disconnect()
    },
    setMode: (mode) => update({ mode }),
    toggleTerrain: () => update({ terrain: !get().terrain }),
    toggleOverlay: (id) =>
      update({ overlays: { ...get().overlays, [id]: !get().overlays[id] } }),
    setStatus: (id, value) => {
      if (get().status[id] !== value)
        set({ status: { ...get().status, [id]: value } })
    },
  }
})

import { create } from 'zustand'
import type { ForecastLayer, WeatherGrid } from '../data/globeWeather'

interface GlobeWeatherState {
  layer: ForecastLayer | null
  leadHours: number
  animate: boolean
  status: 'idle' | 'loading' | 'ready' | 'error'
  grid: WeatherGrid | null
  error: string
  setLayer: (layer: ForecastLayer | null) => void
  setLeadHours: (hours: number) => void
  toggleAnimation: () => void
}
export const useGlobeWeatherStore = create<GlobeWeatherState>((set) => ({
  layer: null, leadHours: 0, animate: true, status: 'idle', grid: null, error: '',
  setLayer: layer => set(state => state.layer === layer ? state : { layer, status: layer ? 'loading' : 'idle', grid: null, error: '' }),
  setLeadHours: hours => { if ([0, 6, 12, 24].includes(hours)) set({ leadHours: hours }) },
  toggleAnimation: () => set(s => ({ animate: !s.animate })),
}))

import { create } from 'zustand'

export const windyLayers = {
  wind: 'Winds', temp: 'Temperature', waves: 'Waves', rain: 'Rain & thunder',
  rainAccu: 'Rain accumulation', thunder: 'Thunderstorms',
} as const
export type WindyLayer = keyof typeof windyLayers
type MapView = 'globe' | 'windy'
interface MapViewState {
  view: MapView
  windyLayer: WindyLayer
  setView: (view: MapView) => void
  setWindyLayer: (layer: WindyLayer) => void
}
function load(): { view: MapView; windyLayer: WindyLayer } {
  try {
    const raw = JSON.parse(localStorage.getItem('globalwatch.map-view') ?? '{}')
    return { view: raw.view === 'windy' ? 'windy' : 'globe', windyLayer: Object.hasOwn(windyLayers, raw.windyLayer) ? raw.windyLayer : 'wind' }
  } catch { return { view: 'globe', windyLayer: 'wind' } }
}
export const useMapViewStore = create<MapViewState>(set => {
  const update = (value: Partial<Pick<MapViewState, 'view' | 'windyLayer'>>) => set(state => {
    const next = { ...state, ...value }
    try { localStorage.setItem('globalwatch.map-view', JSON.stringify({ view: next.view, windyLayer: next.windyLayer })) } catch { /* Session still works. */ }
    return next
  })
  return { ...load(), setView: view => update({ view }), setWindyLayer: windyLayer => update({ windyLayer }) }
})

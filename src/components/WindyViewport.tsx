import { useState } from 'react'
import { useDashboardStore } from '../store/dashboardStore'
import { useMapViewStore, windyLayers, type WindyLayer } from '../store/mapViewStore'
import { MapLoadingStatus } from './MapLoadingStatus'

/** Windy's official embed is the main map surface, with its own timeline and legend. */
export function WindyViewport() {
  const area = useDashboardStore(state => state.area)
  const layer = useMapViewStore(state => state.windyLayer)
  const [loadedUrl, setLoadedUrl] = useState<string | null>(null)
  const bounds = area.bounds
  const span = (bounds.east - bounds.west + 360) % 360 || 360
  const longitude = area.origin === 'global' ? 122 : ((bounds.west + span / 2 + 540) % 360) - 180
  const latitude = area.origin === 'global' ? 13 : Math.max(-80, Math.min(80, (bounds.south + bounds.north) / 2))
  const zoom = area.origin === 'global' ? 3 : Math.max(2, Math.min(10, Math.floor(Math.log2(360 / Math.max(span, bounds.north - bounds.south)))))
  const center = `${latitude.toFixed(3)},${longitude.toFixed(3)},${zoom}`
  const parameters = new URLSearchParams({
    type: 'map', location: 'coordinates', lat: latitude.toFixed(3), lon: longitude.toFixed(3),
    zoom: String(zoom), overlay: layer, level: 'surface',
    product: layer === 'waves' ? 'ecmwfWaves' : 'ecmwf',
    message: 'true',
    metricWind: 'km/h', metricTemp: '°C', metricRain: 'mm',
  })
  const url = `https://embed.windy.com/embed.html?${parameters}`
  return <section className="windy-workspace" aria-label="Windy main map">
    <div className="windy-map-controls">
      <label>Windy layer <select aria-label="Windy weather layer" value={layer} onChange={event => useMapViewStore.getState().setWindyLayer(event.target.value as WindyLayer)}>
        {Object.entries(windyLayers).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
      </select></label>
      <a href={`https://www.windy.com/-Hurricane-tracker/hurricanes?${center}`} target="_blank" rel="noopener noreferrer">Cyclone tracker ↗</a>
      <a href={`https://www.windy.com/?${layer},${center}`} target="_blank" rel="noopener noreferrer">Open forecast ↗</a>
      <small>{area.origin === 'global' ? 'Asia-Pacific' : area.name} · Forecast time and accumulation period are shown in Windy.</small>
    </div>
    <div className="windy-map-surface">
      {loadedUrl !== url && <MapLoadingStatus title="Opening your weather map" detail="Connecting to Windy. Forecast controls stay available above." />}
      <iframe key={url} src={url} title={`Windy ${windyLayers[layer]} map`} onLoad={() => setLoadedUrl(url)} allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
    </div>
  </section>
}

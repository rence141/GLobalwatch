import { forecastLayers, forecastLayerNames, weatherColor, weatherValue, type ForecastLayer } from '../data/globeWeather'
import { useGlobeWeatherStore } from '../store/globeWeatherStore'
import { useMapStore } from '../store/mapStore'
import { useHazardStore } from '../store/hazardStore'

function selectLayer(layer: ForecastLayer | null) {
  const map = useMapStore.getState()
  if (layer && map.imagery !== 'street' && map.imagery !== 'satellite') map.setImagery('street')
  useGlobeWeatherStore.getState().setLayer(layer)
}
export function GlobeWeatherControls() {
  const weather = useGlobeWeatherStore()
  const hazards = useHazardStore()
  return <div className="globe-weather-controls">
    <div className="forecast-layer-buttons">
      <button aria-pressed={!weather.layer} onClick={() => selectLayer(null)}>Off</button>
      {forecastLayers.map(layer => <button key={layer} aria-pressed={weather.layer === layer} onClick={() => selectLayer(layer)}>{forecastLayerNames[layer]}</button>)}
    </div>
    <label className="layer-row">Forecast hour
      <select aria-label="Globe forecast hour" value={weather.leadHours} onChange={e => weather.setLeadHours(Number(e.target.value))}>
        {[0, 6, 12, 24].map(hour => <option key={hour} value={hour}>+{hour} h from snapshot start</option>)}
      </select>
    </label>
    {weather.layer === 'wind' && <button aria-pressed={weather.animate} onClick={weather.toggleAnimation}>{weather.animate ? 'Pause' : 'Animate'} wind flow</button>}
    <button onClick={() => {
      if (!hazards.enabled) hazards.setEnabled(true)
      if (!hazards.visible.TC) hazards.toggle('TC')
      selectLayer('wind')
    }}>Show cyclone reports with winds</button>
    <p className="map-note">Open-Meteo model forecasts sampled on a coarse grid in the visible area. Arrows show wind travel direction; animation is illustrative. Pan to sample a new area. No data stays transparent.</p>
    <p className="map-note">Cyclone locations are GDACS reports, not forecast tracks. Thunderstorm cells are forecast weather codes, not detected lightning.</p>
  </div>
}

export function GlobeWeatherLegend() {
  const weather = useGlobeWeatherStore()
  if (!weather.layer) return null
  const { layer, grid, leadHours } = weather
  const validTime = grid?.times[leadHours]
  const endTime = layer === 'rain24' ? grid?.times[leadHours + 24] : undefined
  const format = (time: number) => new Date(time).toISOString().replace('T', ' ').slice(0, 16) + ' UTC'
  const values = grid?.cells.map(cell => weatherValue(cell, layer, leadHours)).filter((v): v is number => v !== null) ?? []
  const stops = layer === 'temperature' ? [-20, 0, 15, 25, 35, 45] : layer === 'waves' ? [0, 1, 2, 4, 6, 10] : layer === 'rain24' ? [0, 1, 10, 30, 60, 100] : [0, 10, 25, 40, 60, 100]
  const unit = layer === 'temperature' ? '°C' : layer === 'waves' ? 'm' : layer === 'rain24' ? 'mm' : 'km/h'
  return <section className="globe-weather-legend" aria-label="Globe weather legend">
    <div><strong>{forecastLayerNames[layer]}</strong><button onClick={() => selectLayer(null)} aria-label="Hide forecast weather">×</button></div>
    {weather.status === 'loading' && <p role="status">Sampling forecast for this view…</p>}
    {weather.status === 'error' && <p role="status">{weather.error} Basemap retained.</p>}
    {validTime !== undefined && <>
      <p>{format(validTime)}{endTime !== undefined ? ` → ${format(endTime)}` : ''}</p>
      {layer === 'thunderstorms'
        ? <p>Orange: WMO 95/96/99 forecast · {values.filter(v => v === 1).length} sampled cells. Not live lightning.</p>
        : <div className="forecast-scale" aria-label={`Forecast scale in ${unit}`}>{stops.map(value => <span key={value}><i style={{ background: weatherColor(layer, value) }} />{value}{value === stops.at(-1) ? '+' : ''}</span>)}<b>{unit}</b></div>}
      <p>{values.length}/{grid?.cells.length} valid samples · coarse cells, not measured coverage</p>
      <small>Retrieved {format(grid!.retrievedAt)} · <a href={layer === 'waves' ? 'https://open-meteo.com/en/docs/marine-weather-api' : 'https://open-meteo.com/en/docs'} target="_blank" rel="noreferrer">Open-Meteo / CC BY 4.0</a></small>
    </>}
  </section>
}

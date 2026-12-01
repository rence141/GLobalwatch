import {
  overlayNames,
  useMapStore,
  type Overlay,
  type LayerStatus,
} from '../store/mapStore'
import { weatherLayers, weatherLayerNames } from '../store/weatherStore'
import { useDashboardStore } from '../store/dashboardStore'
import { useHazardStore } from '../store/hazardStore'
import { useGfmStore } from '../store/gfmStore'
import { useEonetStore } from '../store/eonetStore'
import { useSettingsStore } from '../store/settingsStore'
import { useMemo } from 'react'
import { useMapViewStore, windyLayers, type WindyLayer } from '../store/mapViewStore'
import { basemapThumb } from '../data/basemapThumbs'
import { navigateTo } from '../cesium/navigation'
import {
  hazardTypes,
  hazardNames,
  hazardColors,
  type HazardType,
} from '../data/hazards'

function Status({ value }: { value?: LayerStatus }) {
  return value === 'loading' ? (
    <small role="status">Loading…</small>
  ) : value === 'error' ? (
    <small role="status" className="map-error">
      Unavailable
    </small>
  ) : null
}

const BASEMAP_SWATCH: Record<string, string> = {
  street: '#d8d2c4',
  satellite: '#2b3a2e',
  gfm: '#1d4ed8',
  clouds: '#64748b',
  thermal: '#b91c1c',
  precipitation: '#2563eb',
}

const BASEMAP_LABELS: Record<string, string> = {
  street: 'Street',
  satellite: 'Satellite',
  gfm: 'Flood extent · GFM',
  ...weatherLayerNames,
}

function Toggle({
  id,
  label,
  pressed,
  onClick,
  status,
}: {
  id: string
  label: string
  pressed: boolean
  onClick: () => void
  status?: LayerStatus
}) {
  return (
    <div className="layer-row">
      <label htmlFor={id}>{label}</label>
      <span className="layer-row-controls">
        <Status value={status} />
        <button
          id={id}
          aria-label={label}
          aria-pressed={pressed}
          className={`toggle${pressed ? ' on' : ''}`}
          onClick={onClick}
        />
      </span>
    </div>
  )
}

const LAYER_LEGEND: { swatch: string; name: string; content: string }[] = [
  {
    swatch: '#64748b',
    name: 'Satellite clouds · VIIRS',
    content: 'True-color satellite photo — clouds, storms, snow, smoke visible as seen from orbit. Polar-night and swath gaps show the basemap underneath; missing data is never treated as clear skies.',
  },
  {
    swatch: '#b91c1c',
    name: 'Thermal · VIIRS Band I5',
    content: 'Surface brightness temperature — warm colors = hot land/cloud tops, cool colors = cold surfaces.',
  },
  {
    swatch: '#2563eb',
    name: 'Precipitation · NASA IMERG',
    content: 'Estimated rain/snow rate — blue intensity = heavier precipitation over the past period.',
  },
  {
    swatch: '#1d4ed8',
    name: 'Flood extent · Copernicus GFM',
    content:
      'Blue shaded areas = observed/modelled floodwater extent derived from Sentinel-1 radar — shows where water is, not depth or official warnings.',
  },
  {
    swatch: hazardColors.FL,
    name: 'Flood reports · GDACS',
    content: 'Blue markers = reported flood event locations from GDACS — report positions, not measured water levels.',
  },
  {
    swatch: hazardColors.TC,
    name: 'Cyclone reports · GDACS',
    content: 'Magenta markers = reported tropical cyclone positions and tracks.',
  },
  {
    swatch: hazardColors.VO,
    name: 'Volcanic reports · GDACS',
    content: 'Red markers = reported volcanic activity locations.',
  },
  {
    swatch: '#f97316',
    name: 'Natural events · NASA EONET',
    content: 'Colored markers + footprints = wildfires, storms, volcanoes and other tracked natural events.',
  },
  {
    swatch: '#ef4444',
    name: 'Earthquake reports · USGS',
    content: 'Red markers sized by magnitude + ellipse = estimated felt/shaking area around each epicenter.',
  },
  {
    swatch: '#7dd3fc',
    name: 'Province boundaries + temperature',
    content:
      'Philippines only, at provincial zoom or closer — outlines are PSA/NAMRIA boundaries; °C labels are Open-Meteo model temperatures, not official observations.',
  },
  {
    swatch: '#e2e8f0',
    name: 'City temperatures',
    content:
      '°C beside major cities on the 3D globe — Open-Meteo current model temperature, not an official observation. Labels thin out as you zoom out so the map stays readable.',
  },
]

function Category({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="layer-category">
      <div className="layer-category-title">{title}</div>
      {children}
    </div>
  )
}

export function MapPanel() {
  const view = useMapViewStore(state => state.view)
  const windyLayer = useMapViewStore(state => state.windyLayer)
  const map = useMapStore()
  const dashboard = useDashboardStore()
  const hazards = useHazardStore()
  const gfm = useGfmStore()
  const eonet = useEonetStore()
  const settings = useSettingsStore()

  const basemapOptions = [
    'street',
    'satellite',
    'gfm',
    ...weatherLayers,
  ] as const

  // Thumbnails are memoized: time-bucketed URLs must not churn on every
  // store update or the preview images reload and flash the color fallback.
  const gfmSceneId = gfm.scenes[0]?.id
  const thumbs = useMemo(() => {
    const map = new Map<string, string | null>()
    for (const id of basemapOptions) {
      const weatherId = (weatherLayers as readonly string[]).includes(id)
        ? (id as (typeof weatherLayers)[number])
        : null
      map.set(id, basemapThumb(id, weatherId, gfm.scenes))
    }
    return map
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gfmSceneId])

  const hazardToggle = (type: HazardType) => () => {
    if (hazards.enabled && hazards.visible[type]) hazards.toggle(type)
    else {
      if (!hazards.enabled) hazards.setEnabled(true)
      if (!hazards.visible[type]) hazards.toggle(type)
    }
  }

  const boundaryIds = (
    ['borders', 'territories', 'eez', 'provinces'] as Overlay[]
  ).filter((id) => id in overlayNames)
  const infraIds = (['airports', 'ports', 'cities'] as Overlay[]).filter(
    (id) => id in overlayNames,
  )

  if (view === 'windy') return <section className="panel-section" aria-label="Map layers">
    <div className="panel-title">Windy map</div>
    <div className="windy-layer-options" role="group" aria-label="Weather layers">
      {Object.entries(windyLayers).map(([id, label]) => <button key={id} aria-pressed={windyLayer === id} onClick={() => useMapViewStore.getState().setWindyLayer(id as WindyLayer)}>{label}</button>)}
    </div>
    <p>Use Windy’s timeline and legend for forecast time and units.</p>
    <p>Cyclone tracker opens Windy’s full tracker. Global Watch earthquake and disaster markers are available on the 3D Globe.</p>
    <button onClick={() => useMapViewStore.getState().setView('globe')}>Return to 3D Globe</button>
  </section>
  return (
    <section className="panel-section" aria-label="Map layers">
      <div className="panel-title">Map layers</div>
      <Category title="Basemap">
        <div className="basemap-grid" role="radiogroup" aria-label="Base map">
          {basemapOptions.map((id) => {
            const thumb = thumbs.get(id) ?? null
            return (
              <button
                key={id}
                className={`basemap-thumb${map.imagery === id ? ' selected' : ''}`}
                aria-pressed={map.imagery === id}
                onClick={() => map.setImagery(id)}
              >
                <span
                  className="basemap-swatch"
                  style={{
                    background: BASEMAP_SWATCH[id],
                    ...(thumb
                      ? {
                          backgroundImage: `url(${thumb})`,
                          backgroundSize: 'cover',
                          backgroundPosition: 'center',
                        }
                      : {}),
                  }}
                  aria-hidden="true"
                />
                <span className="basemap-name">{BASEMAP_LABELS[id]}</span>
              </button>
            )
          })}
        </div>
        <Toggle
          id="terrain"
          label="Terrain / elevation"
          pressed={map.terrain}
          onClick={map.toggleTerrain}
          status={map.status.terrain}
        />
      </Category>

      <Category title="Disaster monitoring">
        <div className="flood-risk-legend" aria-label="Flood report alert colors">
          <strong>Flood report indicators</strong>
          <span><i style={{ background: '#facc15' }} />Reported flood · GDACS green</span>
          <span><i style={{ background: '#f97316' }} />GDACS orange alert</span>
          <span><i style={{ background: '#ef4444' }} />GDACS red alert</span>
          <span><i style={{ background: '#94a3b8' }} />Unknown alert level</span>
          <small>Event-level alerts, not street depth. Blue imagery shows satellite flood extent where available.</small>
        </div>
        {gfm.enabled && <div className="flood-coverage-status" role="status">
          {gfm.state === 'loading' ? 'Looking for flood imagery…' : gfm.state === 'error' ? 'Flood imagery unavailable. Missing coverage does not mean no flooding.' : gfm.scenes.length ? `${gfm.scenes.length} satellite scenes available` : 'No recent flood imagery found for this view. This does not mean no flooding.'}
          {gfm.scenes[0] && <><small>Latest scene: {new Date(gfm.scenes[0].datetime).toLocaleString()}</small><button onClick={() => navigateTo({ type: 'bounds', ...gfm.scenes[0].bounds })}>Show latest satellite coverage</button></>}
        </div>}
        <Toggle
          id="layer-earthquakes"
          label="Earthquake reports"
          pressed={dashboard.showEarthquakes}
          onClick={dashboard.toggleEarthquakes}
        />
        <Toggle
          id="layer-gfm"
          label="Observed flood extent"
          pressed={gfm.enabled}
          onClick={() => (gfm.enabled ? gfm.disconnect() : gfm.connect())}
        />
        <Toggle
          id="layer-floods"
          label="Flood reports (GDACS)"
          pressed={hazards.enabled && hazards.visible.FL}
          onClick={hazardToggle('FL')}
        />
        {hazardTypes
          .filter((type) => type !== 'FL')
          .map((type) => (
            <Toggle
              key={type}
              id={`layer-${type.toLowerCase()}`}
              label={`${hazardNames[type]} (GDACS)`}
              pressed={hazards.enabled && hazards.visible[type]}
              onClick={hazardToggle(type)}
            />
          ))}
        <Toggle
          id="layer-eonet"
          label="Natural events (NASA EONET)"
          pressed={eonet.enabled}
          onClick={() => (eonet.enabled ? eonet.disconnect() : eonet.connect())}
        />
        <div className="layer-row unavailable">
          <label htmlFor="layer-flood-forecast">Flood forecasts</label>
          <span className="layer-row-controls">
            <small className="map-note">No feed connected</small>
            <button
              id="layer-flood-forecast"
              aria-label="Flood forecasts"
              aria-pressed={false}
              className="toggle"
              disabled
            />
          </span>
        </div>
      </Category>

      <Category title="Geographic boundaries">
        {boundaryIds.map((id) => (
          <Toggle
            key={id}
            id={`layer-${id}`}
            label={overlayNames[id]}
            pressed={map.overlays[id]}
            onClick={() => map.toggleOverlay(id)}
            status={map.status[id]}
          />
        ))}
      </Category>

      <Category title="Infrastructure">
        {infraIds.map((id) => (
          <Toggle
            key={id}
            id={`layer-${id}`}
            label={overlayNames[id]}
            pressed={map.overlays[id]}
            onClick={() => map.toggleOverlay(id)}
            status={map.status[id]}
          />
        ))}
        <Toggle
          id="city-temperatures"
          label="City temperatures (°C)"
          pressed={settings.showCityTemperatures}
          onClick={settings.toggleCityTemperatures}
        />
      </Category>

      {map.imagery === 'satellite' && <Status value={map.status.satellite} />}
      <details className="layer-legend">
        <summary>What each layer shows</summary>
        <ul>
          {LAYER_LEGEND.map((entry) => (
            <li key={entry.name}>
              <i style={{ background: entry.swatch }} aria-hidden="true" />
              <span>
                <strong>{entry.name}</strong>
                <small>{entry.content}</small>
              </span>
            </li>
          ))}
        </ul>
      </details>
      <p className="map-note">
        Boundary and place data: Natural Earth / Marine Regions reference.
        Flood extent is satellite-derived model output, not an official
        warning.
      </p>
    </section>
  )
}

import { useState } from 'react'
import { useEarthquakeStore } from '../store/earthquakeStore'
import { useHazardStore } from '../store/hazardStore'
import { useEonetStore, eonetTypes, eonetTypeNames } from '../store/eonetStore'
import { useFlightStore } from '../store/flightStore'
import {
  useWeatherStore,
  weatherLayers,
  weatherLayerNames,
} from '../store/weatherStore'
import { useVesselStore } from '../store/vesselStore'
import { useGfmStore } from '../store/gfmStore'
import { SIGNAL_CLASSIFICATIONS } from '../data/calamity'
import { useDashboardStore } from '../store/dashboardStore'
import { areaContainsPoint } from '../data/area'
import { useCountryPolygon } from '../data/useCountryPolygon'
import { hazardTypes, hazardNames, hazardColors } from '../data/hazards'
import { navigateTo } from '../cesium/navigation'
import { useMapStore } from '../store/mapStore'

export function MapHazardControls() {
  const [open, setOpen] = useState(false)
  const earthquakes = useEarthquakeStore(),
    hazards = useHazardStore(),
    eonet = useEonetStore(),
    flights = useFlightStore(),
    weather = useWeatherStore(),
    vessels = useVesselStore(),
    gfm = useGfmStore(),
    dashboard = useDashboardStore()
  const polygon = useCountryPolygon(dashboard.area)
  const accepts = (longitude: number, latitude: number) =>
    dashboard.hazardScope === 'global' ||
    areaContainsPoint(dashboard.area, longitude, latitude, polygon)
  const quakes =
    earthquakes.snapshot?.reports.filter((report) =>
      accepts(report.longitude, report.latitude),
    ) ?? []
  const naturalEvents =
    eonet.snapshot?.events.filter(
      (event) =>
        eonet.visible[event.calamityType] &&
        accepts(event.longitude, event.latitude),
    ) ?? []
  const updating =
    earthquakes.enabled ||
    hazards.enabled ||
    eonet.enabled ||
    flights.enabled ||
    vessels.enabled ||
    gfm.enabled
  return (
    <section className="map-hazard-controls" aria-label="Map hazard monitoring">
      <button
        className="map-hazard-heading"
        aria-expanded={open}
        aria-controls="map-hazard-options"
        onClick={() => setOpen(!open)}
      >
        <strong>Hazards on map</strong>
        <span>
          {updating ? 'Auto-update' : 'Paused'} {open ? '▴' : '▾'}
        </span>
      </button>
      <div id="map-hazard-options" hidden={!open}>
        <div className="map-hazard-row">
          <label>
            <input
              type="checkbox"
              checked={earthquakes.enabled && dashboard.showEarthquakes}
              onChange={(event) => {
                if (event.target.checked) {
                  if (!earthquakes.enabled) earthquakes.connect()
                  if (!dashboard.showEarthquakes) dashboard.toggleEarthquakes()
                } else if (dashboard.showEarthquakes)
                  dashboard.toggleEarthquakes()
              }}
            />
            <i style={{ background: '#fb923c' }} />
            Earthquakes
          </label>
          <span>
            {!earthquakes.enabled
              ? 'Paused'
              : earthquakes.state === 'loading'
                ? 'Updating…'
                : earthquakes.state === 'error'
                  ? 'Unavailable'
                  : earthquakes.snapshot
                    ? `${quakes.length} reports`
                    : 'Connecting…'}
          </span>
        </div>
        {earthquakes.snapshot && (
          <small className="map-feed-time">
            USGS/NEIC M2.5+ · past{' '}
            {earthquakes.feedRange === 'month' ? 'month' : 'day'} · source
            generated{' '}
            {earthquakes.snapshot.generatedAt === null
              ? 'unknown'
              : new Date(earthquakes.snapshot.generatedAt).toISOString()}
          </small>
        )}
        {earthquakes.state === 'error' && (
          <small className="map-error">
            Previous USGS snapshot may be shown. Current coverage unknown.
          </small>
        )}
        {hazardTypes.map((type) => {
          const feed = hazards.feeds[type]
          const matching =
            feed.snapshot?.reports.filter((report) =>
              accepts(report.longitude, report.latitude),
            ) ?? []
          const count = matching.length
          return (
            <div key={type}>
              <div className="map-hazard-row">
                <label>
                  <input
                    type="checkbox"
                    checked={hazards.enabled && hazards.visible[type]}
                    onChange={(event) => {
                      if (event.target.checked) {
                        if (!hazards.enabled) hazards.setEnabled(true)
                        if (!hazards.visible[type]) hazards.toggle(type)
                      } else if (hazards.visible[type]) hazards.toggle(type)
                    }}
                  />
                  <i style={{ background: hazardColors[type] }} />
                  {hazardNames[type]}
                </label>
                <button
                  className="map-location-count"
                  aria-label={`Locate ${hazardNames[type]}`}
                  disabled={!hazards.enabled || !matching.length}
                  onClick={() => {
                    const report = matching[0]
                    if (!hazards.visible[type]) hazards.toggle(type)
                    dashboard.selectHazard(report.id)
                    navigateTo({
                      type: 'point',
                      longitude: report.longitude,
                      latitude: report.latitude,
                    })
                  }}
                >
                  {!hazards.enabled
                    ? 'Paused'
                    : feed.state === 'loading'
                      ? 'Updating…'
                      : feed.state === 'error'
                        ? 'Unavailable'
                        : feed.snapshot
                          ? `${count} locations${feed.state === 'cached' ? ' · cached' : ''}`
                          : 'Connecting…'}
                </button>
              </div>
              {(feed.state === 'error' || feed.state === 'cached') && (
                <small className="map-error">
                  GDACS refresh unavailable; retained locations may be outdated.
                </small>
              )}
            </div>
          )
        })}
        <div className="map-hazard-row">
          <label>
            <input
              type="checkbox"
              checked={eonet.enabled}
              onChange={(event) =>
                event.target.checked ? eonet.connect() : eonet.disconnect()
              }
            />
            <i style={{ background: '#38bdf8' }} />
            Natural events · NASA EONET
          </label>
          <span>
            {!eonet.enabled
              ? 'Paused'
              : eonet.state === 'loading'
                ? 'Updating…'
                : eonet.state === 'error'
                  ? 'Unavailable'
                  : eonet.snapshot
                    ? `${naturalEvents.length} events`
                    : 'Connecting…'}
          </span>
        </div>
        {eonet.enabled && eonet.snapshot && (
          <div className="eonet-type-row">
            {eonetTypes.map((type) => (
              <button
                key={type}
                className={`eonet-chip${eonet.visible[type] ? ' on' : ''}`}
                aria-pressed={eonet.visible[type]}
                onClick={() => eonet.toggle(type)}
              >
                {eonetTypeNames[type]}
              </button>
            ))}
          </div>
        )}
        {eonet.state === 'error' && (
          <small className="map-error">
            EONET refresh unavailable; retained events may be outdated.
          </small>
        )}
        <div className="map-hazard-row">
          <label>
            <input
              type="checkbox"
              checked={flights.enabled}
              onChange={(event) =>
                event.target.checked ? flights.connect() : flights.disconnect()
              }
            />
            <i style={{ background: '#e2e8f0' }} />
            Live aircraft · ADS-B
          </label>
          <span>
            {!flights.enabled
              ? 'Paused'
              : flights.state === 'loading'
                ? 'Updating…'
                : flights.state === 'error'
                  ? 'Unavailable'
                  : flights.snapshot
                    ? `${flights.snapshot.aircraft.length} aircraft`
                    : 'Connecting…'}
          </span>
        </div>
        {flights.state === 'error' && (
          <small className="map-error">
            ADS-B refresh unavailable; retained positions may be outdated.
          </small>
        )}
        <div className="map-hazard-row">
          <label>
            <input
              type="checkbox"
              checked={vessels.enabled}
              onChange={(event) =>
                event.target.checked ? vessels.connect() : vessels.disconnect()
              }
            />
            <i style={{ background: '#38bdf8' }} />
            Live vessels · AIS
          </label>
          <span>
            {!vessels.enabled
              ? 'Paused'
              : vessels.status === 'connecting'
                ? 'Connecting…'
                : vessels.status === 'error'
                  ? 'Reconnecting…'
                  : vessels.vessels.length
                    ? `${vessels.vessels.length} vessels`
                    : 'Listening…'}
          </span>
        </div>
        {vessels.status === 'error' && (
          <small className="map-error">
            AIS stream interrupted; retrying automatically.
          </small>
        )}
        <div className="map-hazard-row">
          <label>
            <input
              type="checkbox"
              checked={gfm.enabled}
              onChange={(event) =>
                event.target.checked ? gfm.connect() : gfm.disconnect()
              }
            />
            <i style={{ background: '#60a5fa' }} />
            Observed flood extent · Copernicus GFM
          </label>
          <span>
            {!gfm.enabled
              ? 'Paused'
              : gfm.state === 'loading'
                ? 'Updating…'
                : gfm.state === 'error'
                  ? 'Unavailable'
                  : gfm.scenes.length
                    ? `${gfm.scenes.length} scenes`
                    : 'Scanning view…'}
          </span>
        </div>
        {gfm.state === 'error' && (
          <small className="map-error">
            GFM catalog unavailable; retained scenes may be outdated.
          </small>
        )}
        {weatherLayers.map((id) => (
          <div key={id} className="map-hazard-row">
            <label>
              <input
                type="checkbox"
                checked={weather.layers[id]}
                onChange={() =>
                  useMapStore.getState().setImagery(weather.layers[id] ? 'street' : id)
                }
              />
              <i style={{ background: '#7dd3fc' }} />
              {weatherLayerNames[id]}
            </label>
            <span>Imagery overlay</span>
          </div>
        ))}
        <p className="map-note">
          One satellite composite is shown at a time. Coverage can contain
          swath edges and gaps; the basemap remains underneath. These are
          periodic composites, not live video. Animated forecast wind vectors
          and other model fields are available under Weather layers.
        </p>
        <div className="map-hazard-row unavailable">
          <label>
            <input type="checkbox" disabled />
            Tsunami warnings
          </label>
          <span>Not connected</span>
        </div>
        <div className="map-hazard-row unavailable">
          <label>
            <input type="checkbox" disabled />
            3D flood depth
          </label>
          <span>No depth feed</span>
        </div>
        <label className="map-scope-label" htmlFor="map-hazard-scope">
          Report scope
        </label>
        <select
          id="map-hazard-scope"
          value={dashboard.hazardScope}
          onChange={(event) =>
            dashboard.setHazardScope(event.target.value as 'global' | 'focus')
          }
        >
          <option value="global">Worldwide reports</option>
          <option value="focus">Selected area only</option>
        </select>
        <div className="map-hazard-actions">
          <button
            disabled={!quakes.length || !earthquakes.enabled}
            onClick={() => {
              const report = quakes[0]
              if (!dashboard.showEarthquakes) dashboard.toggleEarthquakes()
              dashboard.selectEvent(report.id)
              navigateTo({
                type: 'point',
                longitude: report.longitude,
                latitude: report.latitude,
              })
            }}
          >
            Latest quake in feed
          </button>
          <button
            onClick={() => {
              if (updating) {
                earthquakes.disconnect()
                hazards.setEnabled(false)
                eonet.disconnect()
                flights.disconnect()
                vessels.disconnect()
                gfm.disconnect()
              } else {
                earthquakes.connect()
                hazards.setEnabled(true)
                eonet.connect()
                flights.connect()
                vessels.connect()
                gfm.connect()
              }
            }}
          >
            {updating ? 'Pause updates' : 'Resume updates'}
          </button>
        </div>
        <p>
          USGS refresh: 60 s (15 min for month feed). GDACS: 5 min. EONET: 15
          min. ADS-B: 20 s while visible. Click markers for source details.
        </p>
        <p>
          GDACS shows model/report locations, not measured floodwater or local
          warning levels. Empty feeds do not establish safety.{' '}
          <a href="https://www.gdacs.org/" target="_blank" rel="noreferrer">
            GDACS ↗
          </a>{' '}
          ·{' '}
          <a
            href="https://eonet.gsfc.nasa.gov/"
            target="_blank"
            rel="noreferrer"
          >
            NASA EONET ↗
          </a>
        </p>
        <details className="signal-legend">
          <summary>Signal classification legend</summary>
          <ul>
            {Object.values(SIGNAL_CLASSIFICATIONS).map((signal) => (
              <li key={signal.level}>
                <i style={{ background: signal.color }} />
                <strong>{signal.label}</strong> — {signal.meaning}
              </li>
            ))}
          </ul>
          <p className="map-note">
            Internal visualization categories only. Official PAGASA, PHIVOLCS
            and agency warning levels are preserved separately and are never
            auto-converted.
          </p>
          <p className="map-note">
            Marker icons:{' '}
            <a
              href="https://mapicons.mapsmarker.com/"
              target="_blank"
              rel="noreferrer"
            >
              Map Icons Collection ↗
            </a>{' '}
            (CC BY-SA 3.0). Landslide markers use the closest available icon
            (avalanche).
          </p>
        </details>
      </div>
    </section>
  )
}

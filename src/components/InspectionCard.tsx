import { useMemo } from 'react'
import { useInspectionStore } from '../store/inspectionStore'
import { useDashboardStore } from '../store/dashboardStore'
import { useMapStore } from '../store/mapStore'
import { useEarthquakeStore } from '../store/earthquakeStore'
import { useGfmStore } from '../store/gfmStore'
import { useWeatherStore, weatherLayers } from '../store/weatherStore'
import { viirsCompositeDate } from '../cesium/weather'
import { weatherLabel, compass } from '../data/forecast'
import type { WeatherLayer } from '../store/weatherStore'

const haversineKm = (aLat: number, aLon: number, bLat: number, bLon: number) => {
  const rad = Math.PI / 180
  const dLat = (bLat - aLat) * rad
  const dLon = (bLon - aLon) * rad
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(aLat * rad) * Math.cos(bLat * rad) * Math.sin(dLon / 2) ** 2
  return 6371 * 2 * Math.asin(Math.sqrt(h))
}

const fmt = (n: number | null, digits = 0) =>
  n === null ? '—' : n.toFixed(digits)

function ModeFacts({ mode }: { mode: string }) {
  const point = useInspectionStore((s) => s.point)
  const gfmScenes = useGfmStore((s) => s.scenes)
  const weatherEnabled = useWeatherStore((s) => s.layers)
  const rows = useMemo(() => {
    const viirsDate = viirsCompositeDate().toISOString().slice(0, 10)
    const base: [string, string][] = (() => {
    switch (mode) {
      case 'satellite':
        return [
          ['Source', 'EOX Sentinel-2 cloudless 2024'],
          ['Composition', 'Annual cloud-free mosaic'],
          ['Resolution', '≈10 m (Sentinel-2 native)'],
          ['Acquisition', 'Per-pixel dates vary; not exposed'],
          ['Land cover', 'Visible in imagery; not classified'],
        ]
      case 'clouds':
        return [
          ['Instrument', 'VIIRS · NOAA-20'],
          ['Observation', `Daily composite ${viirsDate}`],
          ['Resolution', '≈375 m at nadir'],
          ['Cloud properties', 'Not measured by this product'],
          ['Coverage', 'Daylit areas; polar night shows basemap'],
        ]
      case 'thermal':
        return [
          ['Instrument', 'VIIRS Band I5 · NOAA-20'],
          ['Observation', `Daily composite ${viirsDate}`],
          ['Product', 'Brightness temperature'],
          ['Coverage', 'Daylit areas; polar night shows basemap'],
        ]
      case 'precipitation':
        return [
          ['Source', 'NASA IMERG'],
          ['Product', 'Precipitation rate composite'],
          ['Resolution', '≈0.1° (~10 km)'],
          ['Latency', '≈36 h behind real time'],
        ]
      case 'gfm': {
        const covering = point
          ? gfmScenes.filter(
              (scene) =>
                point.longitude >= scene.bounds.west &&
                point.longitude <= scene.bounds.east &&
                point.latitude >= scene.bounds.south &&
                point.latitude <= scene.bounds.north,
            )
          : []
        return [
          [
            'Observed flood scenes',
            covering.length
              ? covering
                  .map((s) => new Date(s.datetime).toISOString().slice(0, 10))
                  .join(', ')
              : 'None cover this point',
          ],
          ['Sensor', 'Sentinel-1 SAR (modelled extent)'],
          ['Meaning', 'Scene footprint coverage, not pixel-confirmed inundation'],
        ]
      }
      case 'street':
        return [
          ['Basemap', 'OpenStreetMap'],
          ['Address', 'Reverse geocoded above'],
          ['Roads/buildings', 'Not queried for this point'],
          ['Nearby facilities', 'Reference places not queried'],
        ]
      default:
        return []
    }
    })()
    const overlays = weatherLayers.filter(
      (id) => weatherEnabled[id] && id !== mode,
    )
    return overlays.length
      ? [
          ...base,
          [
            'Also enabled',
            overlays.map((id) => MODE_LABELS[id] ?? id).join(', '),
          ],
        ]
      : base
  }, [mode, point, gfmScenes, weatherEnabled])
  if (!rows.length) return null
  return (
    <dl className="inspect-facts">
      {rows.map(([k, v]) => (
        <div key={k} className="inspect-fact">
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  )
}

const MODE_LABELS: Record<string, string> = {
  street: 'Street map',
  satellite: 'Satellite imagery',
  gfm: 'Flood extent',
  clouds: 'Satellite clouds',
  thermal: 'Thermal imagery',
  precipitation: 'Precipitation',
}

export function InspectionCard() {
  const dataset = useInspectionStore((s) => s.dataset)
  const imagery = useMapStore((s) => s.imagery)
  const dashboard = useDashboardStore()
  const quakes = useEarthquakeStore((s) => s.snapshot)
  const quakeState = useEarthquakeStore((s) => s.state)
  const quakeEnabled = useEarthquakeStore((s) => s.enabled)

  const hasPopup =
    dashboard.selectedEventId ||
    dashboard.selectedHazardId ||
    dashboard.selectedNaturalId ||
    dashboard.selectedFlightId ||
    dashboard.selectedVesselId ||
    dashboard.selectedPlace

  const nearby = useMemo(() => {
    const point = dataset?.point
    if (!point || !quakes || !dashboard.showEarthquakes || !quakeEnabled)
      return []
    return quakes.reports
      .map((r) => ({
        ...r,
        km: haversineKm(
          point.latitude,
          point.longitude,
          r.latitude,
          r.longitude,
        ),
      }))
      .filter((r) => r.km <= 2000)
      .sort((a, b) => a.km - b.km)
      .slice(0, 3)
  }, [dataset, quakes, dashboard.showEarthquakes, quakeEnabled])

  if (!dataset || hasPopup) return null

  const { point, address, conditions, elevation } = dataset
  const mode = String(imagery) as WeatherLayer | 'street' | 'satellite' | 'gfm'
  const modeLabel = MODE_LABELS[mode] ?? 'Map'

  const section = <T,>(s: {
    status: string
    data: T | null
    error: string
  }) =>
    s.status === 'loading' ? (
      <p className="inspect-note">Loading…</p>
    ) : s.status === 'error' ? (
      <p className="inspect-note inspect-error">{s.error}</p>
    ) : s.status === 'unavailable' ? (
      <p className="inspect-note">{s.error}</p>
    ) : null

  const c = conditions.data
  const e = elevation.data
  const maxProfile = e?.profile.length
    ? Math.max(...e.profile.map((p) => p.elevationM))
    : 1
  const minProfile = e?.profile.length
    ? Math.min(...e.profile.map((p) => p.elevationM))
    : 0
  const profileRange = Math.max(maxProfile - minProfile, 1)

  return (
    <section className="inspect-card" aria-label="Location inspection">
      <div className="inspect-head">
        <div>
          <span className="inspect-mode">{modeLabel}</span>
          <span className="inspect-coords">
            {point.latitude.toFixed(3)}°, {point.longitude.toFixed(3)}°
          </span>
        </div>
        <button
          aria-label="Close inspection"
          onClick={() => useInspectionStore.getState().clear()}
        >
          ×
        </button>
      </div>

      <div className="inspect-body">
      <h2 className="inspect-place">
        {address.status === 'ready'
          ? address.data!.displayName
          : address.status === 'loading'
            ? 'Locating…'
            : 'Location name unavailable'}
      </h2>
      <a className="inspect-street-link" target="_blank" rel="noopener noreferrer" href={`https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${point.latitude},${point.longitude}`}>Street View ↗ <span>Historical imagery</span></a>

      <ModeFacts mode={mode} />
      {section(address)}

      <div className="inspect-block">
        <h3>Conditions · model</h3>
        {section(conditions)}
        {c && (
          <dl className="inspect-facts">
            <div className="inspect-fact">
              <dt>Now</dt>
              <dd>
                {weatherLabel(c.weatherCode)} ·{' '}
                {fmt(c.temperatureC, 1)}°C
                {c.apparentC !== null && ` (feels ${fmt(c.apparentC, 1)}°C)`}
              </dd>
            </div>
            <div className="inspect-fact">
              <dt>Wind</dt>
              <dd>
                {fmt(c.windKmh)} km/h {compass(c.windDirection)}
              </dd>
            </div>
            <div className="inspect-fact">
              <dt>Humidity / pressure</dt>
              <dd>
                {fmt(c.humidity)}% · {fmt(c.pressureHpa)} hPa
              </dd>
            </div>
            <div className="inspect-fact">
              <dt>Precip / cloud</dt>
              <dd>
                {c.precipitationMm ? `${fmt(c.precipitationMm, 1)} mm` : '0 mm'}{' '}
                · {fmt(c.cloudCoverPct)}% model cloud
              </dd>
            </div>
            {c.time && (
              <div className="inspect-fact inspect-fact-wide">
                <dt>Model time</dt>
                <dd>
                  {c.time.replace('T', ' ').slice(0, 16)} ({c.timezone})
                </dd>
              </div>
            )}
          </dl>
        )}
      </div>

      <div className="inspect-block">
        <h3>Terrain · model ~90 m</h3>
        {section(elevation)}
        {e && (
          <>
            <dl className="inspect-facts">
              <div className="inspect-fact">
                <dt>Elevation</dt>
                <dd>{fmt(e.elevationM)} m</dd>
              </div>
              <div className="inspect-fact">
                <dt>Slope / aspect</dt>
                <dd>
                  {e.slopePct === null ? '—' : `${e.slopePct}%`}
                  {e.aspectDeg !== null &&
                    e.aspectDeg !== undefined &&
                    ` · ${compass(e.aspectDeg)}`}
                </dd>
              </div>
            </dl>
            {e.profile.length > 1 && (
              <div
                className="inspect-profile"
                role="img"
                aria-label="Elevation profile north to south"
              >
                {e.profile.map((p) => (
                  <span
                    key={p.distanceKm}
                    className="inspect-profile-bar"
                    style={{
                      height: `${Math.max(
                        8,
                        ((p.elevationM - minProfile) / profileRange) * 100,
                      )}%`,
                    }}
                    title={`${p.distanceKm} km · ${p.elevationM} m`}
                  />
                ))}
              </div>
            )}
          </>
        )}
      </div>

      {dashboard.showEarthquakes && quakeEnabled && (
        <div className="inspect-block">
          <h3>Nearby earthquakes</h3>
          {quakeState === 'loading' ? (
            <p className="inspect-note">Loading feed…</p>
          ) : nearby.length === 0 ? (
            <p className="inspect-note">
              No reported events within 2,000 km in the current feed.
            </p>
          ) : (
            <ul className="inspect-quakes">
              {nearby.map((q) => (
                <li key={q.id}>
                  <span className="inspect-quake-mag">
                    M {q.magnitude === null ? '?' : q.magnitude.toFixed(1)}
                  </span>
                  <span>
                    {Math.round(q.km).toLocaleString()} km ·{' '}
                    {q.depthKm === null ? '?' : `${q.depthKm} km`} deep ·{' '}
                    {new Date(q.occurredAt).toISOString().slice(0, 10)}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {quakeState === 'error' && (
            <p className="inspect-note inspect-error">
              Feed unavailable; retained reports may be outdated.
            </p>
          )}
        </div>
      )}

      <details className="inspect-details">
        <summary>Sources &amp; notes</summary>
        <ul>
          <li>Address: BigDataCloud / OpenStreetMap — not official naming.</li>
          <li>Conditions: Open-Meteo model output, not a PAGASA forecast.</li>
          <li>Elevation: Open-Meteo terrain model (~90 m posting).</li>
          <li>Missing observations are shown as unavailable, never as safe.</li>
          <li>Not a substitute for official disaster advisories.</li>
        </ul>
      </details>
      </div>
    </section>
  )
}

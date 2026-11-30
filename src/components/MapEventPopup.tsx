import { useDashboardStore } from '../store/dashboardStore'
import { useEarthquakeStore } from '../store/earthquakeStore'
import { useHazardStore } from '../store/hazardStore'
import { useEonetStore } from '../store/eonetStore'
import { useFlightStore } from '../store/flightStore'
import { useVesselStore } from '../store/vesselStore'
import { useForecastStore } from '../store/forecastStore'
import { weatherLabel, compass } from '../data/forecast'
import { NAV_STATUS_LABELS } from '../data/vessels'
import { CALAMITY_LABELS, SIGNAL_CLASSIFICATIONS } from '../data/calamity'
import { hazardTypes, hazardNames, sourceTime } from '../data/hazards'
import { navigateTo } from '../cesium/navigation'
import { areaContainsPoint } from '../data/area'
import { useCountryPolygon } from '../data/useCountryPolygon'
import { snapshotFreshness } from '../data/earthquakes'
import { useEffect, useState } from 'react'

const utc = (value: number | null) =>
  value === null ? 'Not supplied' : new Date(value).toISOString()
export function MapEventPopup() {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(timer)
  }, [])
  const dashboard = useDashboardStore(),
    earthquakes = useEarthquakeStore(),
    hazards = useHazardStore(),
    eonet = useEonetStore(),
    flights = useFlightStore(),
    vessels = useVesselStore(),
    placeForecast = useForecastStore((s) => s.placeForecast),
    placeStatus = useForecastStore((s) => s.placeStatus),
    placeError = useForecastStore((s) => s.placeError)
  const place = dashboard.selectedPlace
  const polygon = useCountryPolygon(dashboard.area)
  const insideScope = (longitude: number, latitude: number) =>
    dashboard.hazardScope === 'global' ||
    areaContainsPoint(dashboard.area, longitude, latitude, polygon)
  const quake =
    earthquakes.enabled && dashboard.showEarthquakes
      ? earthquakes.snapshot?.reports.find(
          (report) =>
            report.id === dashboard.selectedEventId &&
            insideScope(report.longitude, report.latitude),
        )
      : undefined
  const type = hazardTypes.find(
    (type) =>
      hazards.visible[type] &&
      hazards.feeds[type].snapshot?.reports.some(
        (report) => report.id === dashboard.selectedHazardId,
      ),
  )
  const feed = type ? hazards.feeds[type] : undefined
  const hazard =
    hazards.enabled && type
      ? feed?.snapshot?.reports.find(
          (report) =>
            report.id === dashboard.selectedHazardId &&
            insideScope(report.longitude, report.latitude),
        )
      : undefined
  const natural =
    eonet.enabled && dashboard.selectedNaturalId
      ? eonet.snapshot?.events.find(
          (event) =>
            event.id === dashboard.selectedNaturalId &&
            eonet.visible[event.calamityType] &&
            insideScope(event.longitude, event.latitude),
        )
      : undefined
  const flight =
    flights.enabled && dashboard.selectedFlightId
      ? flights.snapshot?.aircraft.find(
          (aircraft) => aircraft.id === dashboard.selectedFlightId,
        )
      : undefined
  const vessel =
    vessels.enabled && dashboard.selectedVesselId
      ? vessels.vessels.find(
          (entry) => entry.mmsi === dashboard.selectedVesselId,
        )
      : undefined
  if (!quake && !hazard && !natural && !flight && !vessel && !place) return null
  return (
    <section
      className="map-event-popup"
      role="region"
      aria-label="Map event details"
    >
      <div className="map-popup-heading">
        <span>
          {quake
            ? 'USGS · reported epicenter'
            : hazard
              ? `GDACS · ${hazardNames[hazard.type]}`
              : flight
                ? 'ADS-B · live aircraft'
                : vessel
                  ? 'AIS · live vessel'
                  : place
                    ? 'Place · current weather'
                    : `NASA EONET · ${CALAMITY_LABELS[natural!.calamityType]}`}
        </span>
        <button
          aria-label="Close map event details"
          onClick={dashboard.clearEventSelection}
        >
          ×
        </button>
      </div>
      <h2>
        {quake
          ? `M ${quake.magnitude === null ? '?' : quake.magnitude.toFixed(1)} · ${quake.place}`
          : flight
            ? `${flight.callsign} · ${flight.registration ?? flight.aircraftType ?? 'Aircraft'}`
            : vessel
              ? `${vessel.name ?? vessel.callsign ?? `MMSI ${vessel.mmsi}`} · AIS vessel`
              : place
                ? place.name
                : (hazard?.title ?? natural!.title)}
      </h2>
      {quake ? (
        <>
          {(earthquakes.state === 'error' ||
            snapshotFreshness(
              earthquakes.snapshot?.generatedAt ?? null,
              now,
            ) !== 'recent') && (
            <p className="map-error">
              Source snapshot may be outdated. Current coverage is unknown.
            </p>
          )}
          <dl>
            <dt>Event occurred · UTC</dt>
            <dd>{utc(quake.occurredAt)}</dd>
            <dt>Depth</dt>
            <dd>
              {quake.depthKm === null ? 'Unknown' : `${quake.depthKm} km`}
            </dd>
            <dt>Source review / event type</dt>
            <dd>
              {quake.review} · {quake.eventType}
            </dd>
            <dt>Source updated</dt>
            <dd>{utc(quake.updatedAt)}</dd>
          </dl>
          <p>
            Reported location, not confirmation of damage or a tsunami warning.
          </p>
        </>
      ) : hazard ? (
        <>
          {(feed?.state === 'error' || feed?.state === 'cached') && (
            <p className="map-error">
              Retained source locations; refresh unavailable.
            </p>
          )}
          <dl>
            <dt>Source modified</dt>
            <dd>{sourceTime(hazard!.modified)}</dd>
            <dt>Reported period</dt>
            <dd>
              {sourceTime(hazard!.periodStart)} —{' '}
              {sourceTime(hazard!.periodEnd)}
            </dd>
            <dt>GDACS impact class · source estimate</dt>
            <dd>{hazard!.impactClass ?? 'Not supplied'}</dd>
            <dt>Underlying source</dt>
            <dd>{hazard!.source}</dd>
            <dt>Retrieved</dt>
            <dd>{utc(feed?.snapshot?.retrievedAt ?? null)}</dd>
          </dl>
          <p>
            Model/report centroid, not measured flood extent, water depth, an
            official warning or a confirmed current eruption footprint.
          </p>
        </>
      ) : flight ? (
        <>
          {flights.state === 'error' && (
            <p className="map-error">
              ADS-B refresh unavailable; retained positions may be outdated.
            </p>
          )}
          <dl>
            <dt>Altitude</dt>
            <dd>
              {flight.onGround
                ? 'On ground'
                : flight.altitudeFt === null
                  ? 'Unknown'
                  : `${flight.altitudeFt.toLocaleString()} ft (${Math.round(flight.altitudeM ?? 0).toLocaleString()} m)`}
            </dd>
            <dt>Ground speed / heading</dt>
            <dd>
              {flight.groundSpeedKt === null
                ? 'Unknown'
                : `${Math.round(flight.groundSpeedKt)} kt`}
              {flight.headingDeg === null
                ? ''
                : ` · ${Math.round(flight.headingDeg)}°`}
            </dd>
            <dt>Squawk / category</dt>
            <dd>
              {flight.squawk ?? 'Not reported'}
              {flight.category ? ` · ${flight.category}` : ''}
            </dd>
            <dt>Last position report</dt>
            <dd>
              {flight.seenSeconds === null
                ? 'Unknown'
                : `${Math.round(flight.seenSeconds)} s ago`}
            </dd>
            <dt>Retrieved</dt>
            <dd>{utc(flights.retrievedAt)}</dd>
          </dl>
          <p>
            Community ADS-B receiver report. Not an official ATC clearance,
            flight plan, or confirmed airborne status.
          </p>
        </>
      ) : vessel ? (
        <>
          {vessels.status === 'error' && (
            <p className="map-error">
              AIS stream disconnected; reconnecting. Positions may be stale.
            </p>
          )}
          <dl>
            <dt>MMSI</dt>
            <dd>{vessel.mmsi}</dd>
            <dt>Callsign</dt>
            <dd>{vessel.callsign ?? 'Not reported'}</dd>
            <dt>Ship type (AIS code)</dt>
            <dd>{vessel.shipType ?? 'Not reported'}</dd>
            <dt>Speed over ground</dt>
            <dd>
              {vessel.sogKt === null ? 'Unknown' : `${vessel.sogKt.toFixed(1)} kn`}
            </dd>
            <dt>Course / heading</dt>
            <dd>
              {vessel.cogDeg === null
                ? 'Unknown'
                : `${vessel.cogDeg.toFixed(0)}°`}
              {vessel.headingDeg === null
                ? ''
                : ` · heading ${vessel.headingDeg}°`}
            </dd>
            <dt>Navigation status</dt>
            <dd>
              {vessel.navStatus === null
                ? 'Not reported'
                : `${vessel.navStatus} — ${NAV_STATUS_LABELS[vessel.navStatus] ?? 'unlisted code'}`}
            </dd>
            <dt>Last position report</dt>
            <dd>
              {Math.max(0, Math.round((now - vessel.lastReportMs) / 1000))} s
              ago
            </dd>
          </dl>
          <p>
            Shore-receiver AIS report. Not a flag-state, coast-guard or
            official vessel-tracking feed.
          </p>
        </>
      ) : place ? (
        <>
          {placeStatus === 'loading' && (
            <p className="map-note">Retrieving current conditions…</p>
          )}
          {placeStatus === 'error' && (
            <p className="map-error">
              {placeError || 'Weather unavailable for this location.'}
            </p>
          )}
          {placeForecast?.current && (
            <dl>
              <dt>Condition</dt>
              <dd>{weatherLabel(placeForecast.current.weatherCode)}</dd>
              <dt>Temperature</dt>
              <dd>
                {placeForecast.current.temperatureC === null
                  ? 'Unknown'
                  : `${placeForecast.current.temperatureC.toFixed(1)}°C`}
                {placeForecast.current.apparentC !== null &&
                  ` · feels ${placeForecast.current.apparentC.toFixed(1)}°C`}
              </dd>
              <dt>Humidity</dt>
              <dd>
                {placeForecast.current.humidity === null
                  ? 'Unknown'
                  : `${Math.round(placeForecast.current.humidity)}%`}
              </dd>
              <dt>Wind</dt>
              <dd>
                {placeForecast.current.windKmh === null
                  ? 'Unknown'
                  : `${Math.round(placeForecast.current.windKmh)} km/h`}
                {` ${compass(placeForecast.current.windDirection)}`}
              </dd>
              <dt>Precipitation</dt>
              <dd>
                {placeForecast.current.precipitationMm
                  ? `${placeForecast.current.precipitationMm.toFixed(1)} mm`
                  : 'None reported'}
              </dd>
              <dt>Model time</dt>
              <dd>
                {placeForecast.current.time?.replace('T', ' ').slice(0, 16) ??
                  'Unknown'}{' '}
                ({placeForecast.timezone})
              </dd>
              <dt>Coordinates</dt>
              <dd>
                {place.latitude.toFixed(4)}°, {place.longitude.toFixed(4)}°
              </dd>
            </dl>
          )}
          <p>
            Open-Meteo model output for the selected place. Not an official
            PAGASA forecast, warning, or rainfall advisory.
          </p>
        </>
      ) : (
        <>
          {eonet.state === 'error' && (
            <p className="map-error">
              EONET refresh unavailable; retained events may be outdated.
            </p>
          )}
          <dl>
            <dt>Calamity type</dt>
            <dd>{CALAMITY_LABELS[natural!.calamityType]}</dd>
            <dt>EONET category</dt>
            <dd>{natural!.category}</dd>
            <dt>Latest observation · UTC</dt>
            <dd>{utc(natural!.observedAt)}</dd>
            <dt>Internal signal</dt>
            <dd>
              {SIGNAL_CLASSIFICATIONS.information.label} —{' '}
              {SIGNAL_CLASSIFICATIONS.information.meaning}
            </dd>
            <dt>Data provider</dt>
            <dd>NASA Earth Observatory Natural Event Tracker (EONET)</dd>
            <dt>Verification</dt>
            <dd>Curated event report; not an official warning</dd>
            <dt>Retrieved</dt>
            <dd>{utc(eonet.retrievedAt)}</dd>
            <dt>Geographic coverage</dt>
            <dd>
              {natural!.geometry
                ? 'Event footprint polygon supplied by source'
                : 'Point location only; extent unknown'}
            </dd>
          </dl>
          <p>
            Satellite/event-tracker report. Not a measured inundation boundary,
            official warning, or confirmation of ongoing impact.
          </p>
        </>
      )}
      <div className="map-hazard-actions">
        <button
          onClick={() =>
            navigateTo({
              type: 'point',
              longitude: (quake ?? hazard ?? natural ?? flight ?? vessel ?? place)!
                .longitude,
              latitude: (quake ?? hazard ?? natural ?? flight ?? vessel ?? place)!
                .latitude,
            })
          }
        >
          Center location
        </button>
        {(quake ?? hazard)?.url && (
          <a
            href={(quake ?? hazard)!.url!}
            target="_blank"
            rel="noreferrer"
          >
            Original source ↗
          </a>
        )}
        {natural?.link && (
          <a href={natural.link} target="_blank" rel="noreferrer">
            EONET event ↗
          </a>
        )}
      </div>
    </section>
  )
}

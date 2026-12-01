import { useEffect, useState } from 'react'
import { useEarthquakeStore } from '../store/earthquakeStore'
import { useDashboardStore } from '../store/dashboardStore'
import { areaContainsPoint } from '../data/area'
import { useCountryPolygon } from '../data/useCountryPolygon'
import { snapshotFreshness } from '../data/earthquakes'
import { navigateTo } from '../cesium/navigation'

const utc = (value: number) =>
  new Date(value).toISOString().replace('T', ' ').replace('Z', ' UTC')
export function EarthquakePanel({ active }: { active: boolean }) {
  const feed = useEarthquakeStore()
  const dashboard = useDashboardStore()
  const [now, setNow] = useState(Date.now)
  const polygon = useCountryPolygon(dashboard.area)
  useEffect(() => {
    if (!active) return
    const timer = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(timer)
  }, [active])
  const snapshot = feed.enabled ? feed.snapshot : null
  const reports =
    snapshot?.reports.filter((report) =>
      areaContainsPoint(
        dashboard.area,
        report.longitude,
        report.latitude,
        polygon,
      ),
    ) ?? []
  const selected = reports.find(
    (report) => report.id === dashboard.selectedEventId,
  )
  const freshness = snapshotFreshness(snapshot?.generatedAt ?? null, now)
  return (
    <section
      id="monitor-quakes"
      className="panel-section earthquake-panel"
      aria-label="Earthquake monitoring"
    >
      <div className="section-heading">
        <h2>Earthquake reports</h2>
        <span className="status-tag">
          {!feed.enabled
            ? 'Not connected'
            : feed.state === 'error'
              ? 'Refresh unavailable'
              : feed.state === 'loading'
                ? 'Loading'
                : freshness === 'recent'
                  ? 'Source snapshot'
                  : freshness === 'stale'
                    ? 'Outdated snapshot'
                    : 'Freshness unknown'}
        </span>
      </div>
      <p className="map-note">
        USGS/NEIC · M2.5+ · past{' '}
        {feed.feedRange === 'month' ? '30 days' : '24 hours'} ·{' '}
        {dashboard.area.name}
      </p>
      {!feed.enabled ? (
        <p className="map-note">
          Paused — resume from <strong>Hazards on map</strong>.
        </p>
      ) : (
        <>
          {feed.state === 'error' && (
            <p role="status" className="map-error">
              {feed.error}.{' '}
              {snapshot
                ? 'Showing the previous snapshot.'
                : 'No report data available.'}
            </p>
          )}
          {snapshot && (
            <>
              <div className="settings-row">
                <label htmlFor="quake-layer">Show reports on map</label>
                <button
                  id="quake-layer"
                  className={`toggle${dashboard.showEarthquakes ? ' on' : ''}`}
                  aria-pressed={dashboard.showEarthquakes}
                  onClick={dashboard.toggleEarthquakes}
                />
              </div>
              <div className="settings-row">
                <label htmlFor="quake-range">Feed range</label>
                <select
                  id="quake-range"
                  value={feed.feedRange}
                  onChange={(event) =>
                    feed.setFeedRange(
                      event.target.value as 'day' | 'month',
                    )
                  }
                >
                  <option value="day">Past 24 hours</option>
                  <option value="month">Past 30 days</option>

                </select>
              </div>
              <p className="report-count">
                {reports.length} matching{' '}
                {reports.length === 1 ? 'report' : 'reports'}
              </p>
              {reports.length === 0 && (
                <p className="map-note">
                  No reports in this area — not a safety assessment.
                </p>
              )}
              <div className="report-list">
                {reports.slice(0, 15).map((report) => (
                  <button
                    key={report.id}
                    className={
                      report.id === dashboard.selectedEventId ? 'selected' : ''
                    }
                    onClick={() => {
                      dashboard.selectEvent(report.id)
                      navigateTo({
                        type: 'point',
                        longitude: report.longitude,
                        latitude: report.latitude,
                      })
                    }}
                  >
                    <strong>
                      M{' '}
                      {report.magnitude === null
                        ? '?'
                        : report.magnitude.toFixed(1)}
                    </strong>
                    <span>
                      {report.place}
                      <small>
                        {report.eventType} · {utc(report.occurredAt)}
                      </small>
                    </span>
                  </button>
                ))}
              </div>
              {reports.length > 15 && (
                <p className="map-note">
                  Showing the latest 15 of {reports.length} — narrow the area
                  for a shorter list.
                </p>
              )}
              {selected && (
                <div
                  className="report-detail"
                  role="region"
                  aria-label="Selected earthquake report"
                >
                  <h3>{selected.place}</h3>
                  <dl>
                    <dt>Event type</dt>
                    <dd>{selected.eventType}</dd>
                    <dt>Event occurred</dt>
                    <dd>{utc(selected.occurredAt)}</dd>
                    <dt>Depth</dt>
                    <dd>
                      {selected.depthKm === null
                        ? 'Not supplied'
                        : `${selected.depthKm} km`}
                    </dd>
                    <dt>Source review</dt>
                    <dd>{selected.review}</dd>
                    <dt>Last source update</dt>
                    <dd>
                      {selected.updatedAt === null
                        ? 'Not supplied'
                        : utc(selected.updatedAt)}
                    </dd>
                  </dl>
                  {selected.url && (
                    <a href={selected.url} target="_blank" rel="noreferrer">
                      Open original USGS report ↗
                    </a>
                  )}
                </div>
              )}
            </>
          )}
        </>
      )}
      <details className="feed-details">
        <summary>Feed details &amp; source</summary>
        {snapshot && (
          <>
            <p className="snapshot-time">
              Feed generated:{' '}
              {snapshot.generatedAt === null
                ? 'not provided'
                : utc(snapshot.generatedAt)}
            </p>
            <p className="snapshot-time">
              Retrieved:{' '}
              {feed.retrievedAt === null ? 'unknown' : utc(feed.retrievedAt)}
            </p>
            {(freshness !== 'recent' || feed.state === 'error') && (
              <p className="map-error" role="status">
                Do not interpret this snapshot as current coverage.
              </p>
            )}
            {snapshot.omitted > 0 && (
              <p className="map-note">
                {snapshot.omitted} incomplete or duplicate source records
                omitted.
              </p>
            )}
          </>
        )}
        <p className="map-note">
          Updates automatically every 60 seconds while this page is visible.
        </p>
        <p className="map-note">
          Source:{' '}
          <a
            href="https://earthquake.usgs.gov/earthquakes/feed/v1.0/geojson.php"
            target="_blank"
            rel="noreferrer"
          >
            U.S. Geological Survey
          </a>
          . Event times are supplied by USGS. A source report is not a
          confirmation of damage, an emergency declaration or a tsunami
          warning.
        </p>
      </details>
    </section>
  )
}

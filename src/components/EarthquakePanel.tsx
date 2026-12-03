import { useEffect, useState } from 'react'
import { Activity, AlertCircle, Calendar, Clock, ExternalLink, Filter, Info, MapPin, RefreshCw } from 'lucide-react'
import { useEarthquakeStore } from '../store/earthquakeStore'
import { useDashboardStore } from '../store/dashboardStore'
import { areaContainsPoint } from '../data/area'
import { useCountryPolygon } from '../data/useCountryPolygon'
import { snapshotFreshness } from '../data/earthquakes'
import { navigateTo } from '../cesium/navigation'
import { Icon } from './Icon'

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

  const statusIcon = !feed.enabled
    ? Activity
    : feed.state === 'error'
      ? AlertCircle
      : feed.state === 'loading'
        ? RefreshCw
        : freshness === 'recent'
          ? Activity
          : freshness === 'stale'
            ? Clock
            : Info

  const statusLabel = !feed.enabled
    ? 'Paused'
    : feed.state === 'error'
      ? 'Error'
      : feed.state === 'loading'
        ? 'Loading'
        : freshness === 'recent'
          ? 'Live'
          : freshness === 'stale'
            ? 'Stale'
            : 'Unknown'

  return (
    <section
      id="monitor-quakes"
      className="panel-section earthquake-panel icon-panel"
      aria-label="Earthquake monitoring"
    >
      <div className="section-heading icon-header">
        <div className="header-icon">
          <Icon icon={Activity} size={20} />
        </div>
        <h2>Earthquakes</h2>
        <div className="status-badge" data-status={statusLabel.toLowerCase()}>
          <Icon icon={statusIcon} size={12} />
          <span>{statusLabel}</span>
        </div>
      </div>

      <div className="metadata-row">
        <span className="meta-item">
          <Icon icon={MapPin} size={12} />
          {dashboard.area.name}
        </span>
        <span className="meta-item">
          <Icon icon={Calendar} size={12} />
          {feed.feedRange === 'month' ? '30d' : '24h'}
        </span>
        <span className="meta-item">
          <Icon icon={Filter} size={12} />
          M2.5+
        </span>
      </div>

      {!feed.enabled ? (
        <div className="empty-state">
          <Icon icon={Activity} size={24} className="empty-icon" />
          <p>Feed paused</p>
          <small>Enable from Hazards panel</small>
        </div>
      ) : (
        <>
          {feed.state === 'error' && (
            <div className="error-banner" role="status">
              <Icon icon={AlertCircle} size={14} />
              <span>
                {feed.error}.{' '}
                {snapshot ? 'Showing previous data.' : 'No data available.'}
              </span>
            </div>
          )}

          <div className="controls-row">
            <button
              className={`icon-toggle${dashboard.showEarthquakes ? ' on' : ''}`}
              onClick={dashboard.toggleEarthquakes}
              aria-pressed={dashboard.showEarthquakes}
              title="Show on map"
            >
              <Icon icon={MapPin} size={16} />
            </button>
            <select
              value={feed.feedRange}
              onChange={(event) =>
                feed.setFeedRange(event.target.value as 'day' | 'month')
              }
              className="compact-select"
              aria-label="Feed range"
            >
              <option value="day">24h</option>
              <option value="month">30d</option>
            </select>
          </div>

          <div className="count-badge">
            {reports.length} {reports.length === 1 ? 'report' : 'reports'}
          </div>

          {reports.length === 0 && (
            <div className="empty-state small">
              <Icon icon={Activity} size={20} className="empty-icon" />
              <p>No reports in area</p>
            </div>
          )}

          <div className="report-list compact">
            {reports.slice(0, 10).map((report) => (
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
                <div className="report-magnitude">
                  M{report.magnitude === null ? '?' : report.magnitude.toFixed(1)}
                </div>
                <div className="report-info">
                  <span className="report-place">{report.place}</span>
                  <span className="report-meta">
                    {report.eventType} · {utc(report.occurredAt)}
                  </span>
                </div>
              </button>
            ))}
          </div>

          {reports.length > 10 && (
            <p className="map-note">
              Showing latest 10 of {reports.length}
            </p>
          )}

          {selected && (
            <div className="report-detail compact">
              <h3>{selected.place}</h3>
              <div className="detail-grid">
                <div className="detail-item">
                  <span className="detail-label">Type</span>
                  <span className="detail-value">{selected.eventType}</span>
                </div>
                <div className="detail-item">
                  <span className="detail-label">Time</span>
                  <span className="detail-value">{utc(selected.occurredAt)}</span>
                </div>
                <div className="detail-item">
                  <span className="detail-label">Depth</span>
                  <span className="detail-value">
                    {selected.depthKm === null ? 'N/A' : `${selected.depthKm} km`}
                  </span>
                </div>
                <div className="detail-item">
                  <span className="detail-label">Review</span>
                  <span className="detail-value">{selected.review}</span>
                </div>
              </div>
              {selected.url && (
                <a href={selected.url} target="_blank" rel="noreferrer" className="detail-link">
                  <Icon icon={ExternalLink} size={12} />
                  USGS Report
                </a>
              )}
            </div>
          )}
        </>
      )}

      <details className="feed-details compact">
        <summary>
          <Icon icon={Info} size={12} />
          Source details
        </summary>
        {snapshot && (
          <div className="feed-meta">
            <span>Generated: {snapshot.generatedAt === null ? 'N/A' : utc(snapshot.generatedAt)}</span>
            <span>Retrieved: {feed.retrievedAt === null ? 'N/A' : utc(feed.retrievedAt)}</span>
            {snapshot.omitted > 0 && <span>{snapshot.omitted} records omitted</span>}
          </div>
        )}
        <p className="map-note">
          Updates every 60s. USGS/NEIC M2.5+. Not a safety assessment.
        </p>
      </details>
    </section>
  )
}

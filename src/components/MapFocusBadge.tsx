import { useDashboardStore } from '../store/dashboardStore'
import { useEarthquakeStore } from '../store/earthquakeStore'
import { ZOOM_TIER_INFO } from '../data/calamity'
import { navigateTo } from '../cesium/navigation'

export function MapFocusBadge() {
  const dashboard = useDashboardStore()
  const feed = useEarthquakeStore()
  return (
    <div className="map-focus-badge">
      <div>
        <small>
          AREA OF INTEREST · {ZOOM_TIER_INFO[dashboard.zoomTier].label.toUpperCase()}
        </small>
        <strong>{dashboard.area.name}</strong>
      </div>
      <button
        onClick={() => navigateTo({ type: 'bounds', ...dashboard.area.bounds })}
      >
        Frame
      </button>
      {dashboard.selecting && (
        <p role="status">
          {dashboard.anchor
            ? 'Choose the opposite corner'
            : 'Choose the first corner'}{' '}
          · Esc to cancel
        </p>
      )}
      {feed.enabled && feed.snapshot && (
        <p>
          USGS source snapshot
          {feed.state === 'error' ? ' · refresh unavailable' : ''} · epicenter
          markers
        </p>
      )}
    </div>
  )
}

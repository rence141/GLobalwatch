import { useHazardStore } from '../store/hazardStore'
import { useEarthquakeStore } from '../store/earthquakeStore'
import { useEonetStore } from '../store/eonetStore'

export function WorkspaceBanner() {
  const feed = useEarthquakeStore()
  const hazards = useHazardStore()
  const eonet = useEonetStore()
  const active = [feed.enabled, hazards.enabled, eonet.enabled].filter(
    Boolean,
  ).length
  const label =
    active === 0
      ? 'No observation feed connected'
      : eonet.state === 'error'
        ? 'EONET refresh unavailable; retained events may be outdated'
        : eonet.state === 'loading' && active === 1
          ? 'Retrieving NASA EONET events'
          : feed.state === 'error'
            ? feed.snapshot
              ? 'USGS refresh unavailable; previous snapshot retained'
              : 'USGS feed unavailable'
            : feed.state === 'loading' && !hazards.enabled && !eonet.enabled
              ? 'Retrieving USGS reports'
              : active > 0
                ? 'Live observation feeds active'
                : 'Monitoring paused'
  return (
    <div className="reference-banner">
      {label} · Philippine geography validation pending · Supplements official
      disaster advisories — does not replace them
    </div>
  )
}

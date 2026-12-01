import { useProviderStore } from '../store/providerStore'
import { useDashboardStore } from '../store/dashboardStore'

export function SourceSummary() {
  const connections = useProviderStore((state) => state.connections)
  const entries = Object.values(connections)
  const ready = entries.filter((entry) => entry.state === 'ready').length
  const cached = entries.filter((entry) => entry.state === 'cached').length
  const failed = entries.filter((entry) => entry.state === 'error').length
  return (
    <section
      id="monitor-sources"
      className="panel-section source-summary"
      aria-label="Source health overview"
    >
      <div className="section-heading">
        <h2>Source health</h2>
        <button onClick={() => useDashboardStore.getState().setPanel('sources')}>
          Details
        </button>
      </div>
      <dl className="health-grid">
        <div>
          <dt>Loaded</dt>
          <dd>{ready}</dd>
        </div>
        <div>
          <dt>Cached</dt>
          <dd>{cached}</dd>
        </div>
        <div>
          <dt>Unavailable</dt>
          <dd>{failed}</dd>
        </div>
      </dl>
      <p className="map-note">
        Connection states describe data availability, not hazard or readiness
        levels.
      </p>
    </section>
  )
}

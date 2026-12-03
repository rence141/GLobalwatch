import { Plane, Ship, AlertTriangle, Info } from 'lucide-react'
import { useMapStore } from '../store/mapStore'
import { useDashboardStore } from '../store/dashboardStore'
import { ForecastPanel } from './ForecastPanel'
import { Icon } from './Icon'

export function MonitoringPanels() {
  function referenceLayer(id: 'airports' | 'ports') {
    const store = useMapStore.getState()
    if (!store.overlays[id]) store.toggleOverlay(id)
    useDashboardStore.getState().setPanel('layers')
  }

  return (
    <>
      <ForecastPanel />

      <section className="panel-section icon-panel">
        <div className="section-heading icon-header">
          <div className="header-icon">
            <Icon icon={Plane} size={20} />
          </div>
          <h2>Monitoring</h2>
        </div>

        <div className="monitoring-grid">
          <button
            className="monitoring-card"
            onClick={() => referenceLayer('airports')}
            title="Enable airport reference locations"
          >
            <div className="card-icon">
              <Icon icon={Plane} size={24} />
            </div>
            <div className="card-content">
              <h3>Aviation</h3>
              <p>ADS-B traffic</p>
            </div>
          </button>

          <button
            className="monitoring-card"
            onClick={() => referenceLayer('ports')}
            title="Enable seaport reference locations"
          >
            <div className="card-icon">
              <Icon icon={Ship} size={24} />
            </div>
            <div className="card-content">
              <h3>Maritime</h3>
              <p>AIS vessels</p>
            </div>
          </button>
        </div>

        <p className="map-note compact">
          Reference locations, not live traffic
        </p>
      </section>

      <section className="panel-section icon-panel">
        <div className="section-heading icon-header">
          <div className="header-icon">
            <Icon icon={AlertTriangle} size={20} />
          </div>
          <h2>Readiness</h2>
          <span className="status-badge" data-status="unknown">
            Unknown
          </span>
        </div>

        <div className="empty-state">
          <Icon icon={Info} size={24} className="empty-icon" />
          <p>No preparedness data connected</p>
          <small>Scores unavailable</small>
        </div>
      </section>
    </>
  )
}

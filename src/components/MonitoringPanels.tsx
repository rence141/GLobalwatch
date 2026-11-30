import { useMapStore } from '../store/mapStore'
import { useDashboardStore } from '../store/dashboardStore'
import { ForecastPanel } from './ForecastPanel'

export function MonitoringPanels() {
  function referenceLayer(id: 'airports' | 'ports') {
    const store = useMapStore.getState()
    if (!store.overlays[id]) store.toggleOverlay(id)
    useDashboardStore.getState().setPanel('layers')
  }
  return (
    <>
      <ForecastPanel />
      <section
        className="panel-section"
        aria-label="Civilian monitoring availability"
      >
        <h2>Civilian monitoring</h2>
        <div className="capability-row">
          <div>
            <h3>Aviation</h3>
            <p>
              Live ADS-B positions are shown when the aircraft layer is
              enabled; coverage depends on the receiver network.
            </p>
          </div>
          <button onClick={() => referenceLayer('airports')}>Airports</button>
        </div>
        <div className="capability-row">
          <div>
            <h3>Maritime</h3>
            <p>
              Live AIS vessel positions are shown when the vessel layer is
              enabled; coverage depends on shore stations.
            </p>
          </div>
          <button onClick={() => referenceLayer('ports')}>Seaports</button>
        </div>
        <p className="map-note">
          Airport and seaport buttons enable static reference locations, not
          traffic observations.
        </p>
      </section>
      <section className="panel-section" aria-label="Readiness overview">
        <div className="section-heading">
          <h2>Readiness</h2>
          <span className="status-tag">Unknown</span>
        </div>
        <p>
          No verified preparedness assessments or resource inventories have been
          connected. No readiness score is assigned.
        </p>
      </section>
    </>
  )
}

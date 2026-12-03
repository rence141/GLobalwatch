import { lazy, Suspense, useEffect } from 'react'
import { MapPanel } from './components/MapPanel'
import { SettingsPanel } from './components/SettingsPanel'
import { SourcePanel } from './components/SourcePanel'
import { RuntimeNotice } from './components/RuntimeNotice'
import { AreaPanel } from './components/AreaPanel'
import { SourceSummary } from './components/SourceSummary'
import { EarthquakePanel } from './components/EarthquakePanel'
import { MonitoringPanels } from './components/MonitoringPanels'
import { Toolbar } from './components/Toolbar'
import { LocationStartup } from './components/LocationStartup'
import { useDashboardStore, type WorkspaceTab } from './store/dashboardStore'
import { MonitoringLifecycle } from './components/MonitoringLifecycle'
import { MapHazardControls } from './components/MapHazardControls'
import { MapEventPopup } from './components/MapEventPopup'
import { InspectionCard } from './components/InspectionCard'
import { InspectionLifecycle } from './components/InspectionLifecycle'
import { LoadingScreen } from './components/LoadingScreen'
import { GlobeWeatherLegend } from './components/GlobeWeatherControls'
import { MapClock } from './components/ReferenceClock'
import { WindyViewport } from './components/WindyViewport'
import { useInspectionStore } from './store/inspectionStore'
import { useMapViewStore } from './store/mapViewStore'

const MapViewport = lazy(async () => {
  await new Promise<void>((resolve) =>
    requestAnimationFrame(() => setTimeout(resolve, 0)),
  )
  const module = await import('./components/MapViewport')
  return { default: module.MapViewport }
})

const panels: {
  id: WorkspaceTab
  label: string
  body: (active: boolean) => React.ReactNode
}[] = [
  {
    id: 'overview',
    label: 'Monitor',
    body: (active) => (
      <>
        <nav className="panel-jumpnav" aria-label="Monitor sections">
          {[
            ['monitor-area', 'Area'],
            ['monitor-quakes', 'Quakes'],
            ['monitor-forecast', 'Forecast'],
            ['monitor-sources', 'Feeds'],
          ].map(([id, label]) => (
            <button
              key={id}
              onClick={() =>
                document
                  .getElementById(id)
                  ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
              }
            >
              {label}
            </button>
          ))}
        </nav>
        <AreaPanel />
        <MapHazardControls />
        <EarthquakePanel active={active} />
        <MonitoringPanels />
        <SourceSummary />
      </>
    ),
  },
  { id: 'layers', label: 'Layers', body: () => <MapPanel /> },
  {
    id: 'sources',
    label: 'Sources',
    body: () => (
      <>
        <SourcePanel />
        <SettingsPanel />
      </>
    ),
  },
]

export default function App() {
  const panel = useDashboardStore((state) => state.panel)
  const view = useMapViewStore(state => state.view)
  const inspectionOpen = useInspectionStore((state) => state.open)
  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && useDashboardStore.getState().selecting) {
        event.preventDefault()
        useDashboardStore.getState().cancelSelection()
      } else if (event.key === 'Escape') {
        useDashboardStore.getState().clearEventSelection()
      }
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [])
  return (
    <>
      <RuntimeNotice />
      <MonitoringLifecycle />
      <InspectionLifecycle />
      <LocationStartup />
      <main className="app-main">
        <section className={`map-frame map-view-${view}`} aria-label="Geographic workspace">
          {view === 'globe' && <LoadingScreen />}
          {view === 'windy' ? <WindyViewport /> : <Suspense
            fallback={
              <div className="viewport map-loading" role="status">
                Loading map renderer…
              </div>
            }
          >
            <MapViewport />
          </Suspense>}
          <Toolbar />
          <button
            className="map-layers-shortcut"
            aria-label="Map layers"
            aria-expanded={panel === 'layers'}
            aria-controls="workspace-layers"
            onClick={() => useDashboardStore.getState().setPanel(panel === 'layers' ? null : 'layers')}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="m12 3-9 5 9 5 9-5-9-5Zm-9 10 9 5 9-5M3 18l9 5 9-5" /></svg>
            Layers
          </button>
          {panels.map((entry) => (
            <aside
              key={entry.id}
              id={`workspace-${entry.id}`}
              className={`floating-panel${entry.id === 'layers' ? ' layers-side-panel' : ''}${panel === entry.id ? ' open' : ''}`}
              aria-label={`${entry.label} panel`}
              aria-hidden={panel !== entry.id}
              inert={panel !== entry.id}
            >
              <div className="floating-panel-bar">
                <span className="floating-panel-title">{entry.label}</span>
                <button
                  className="floating-panel-close"
                  aria-label={`Close ${entry.label} panel`}
                  onClick={() =>
                    useDashboardStore.getState().setPanel(null)
                  }
                >
                  ×
                </button>
              </div>
              <div className="floating-panel-body">
                {entry.body(panel === entry.id)}
              </div>
            </aside>
          ))}
          {view === 'globe' && (
            <>
              <MapEventPopup />
              <InspectionCard />
              <MapClock />
              {!inspectionOpen && <GlobeWeatherLegend />}
            </>
          )}
        </section>
      </main>
    </>
  )
}

import { lazy, Suspense, useEffect } from 'react'
import { MapPanel } from './components/MapPanel'
import { SettingsPanel } from './components/SettingsPanel'
import { SourcePanel } from './components/SourcePanel'
import { appConfig } from './config/app'
import { RuntimeNotice } from './components/RuntimeNotice'
import { GeographicSearch } from './components/GeographicSearch'
import { AreaPanel } from './components/AreaPanel'
import { SourceSummary } from './components/SourceSummary'
import { EarthquakePanel } from './components/EarthquakePanel'
import { MonitoringPanels } from './components/MonitoringPanels'
import { Toolbar } from './components/Toolbar'
import { FeedStatus } from './components/FeedStatus'
import { ReferenceClock } from './components/ReferenceClock'
import { WorkspaceBanner } from './components/WorkspaceBanner'
import { MapFocusBadge } from './components/MapFocusBadge'
import { useDashboardStore, type WorkspaceTab } from './store/dashboardStore'
import { MonitoringLifecycle } from './components/MonitoringLifecycle'
import { MapHazardControls } from './components/MapHazardControls'
import { MapEventPopup } from './components/MapEventPopup'
import { LoadingScreen } from './components/LoadingScreen'
import { GlobeWeatherLegend } from './components/GlobeWeatherControls'
import { WindyViewport } from './components/WindyViewport'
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
        <AreaPanel />
        <SourceSummary />
        <EarthquakePanel active={active} />
        <MonitoringPanels />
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
      <WorkspaceBanner />
      <RuntimeNotice />
      <MonitoringLifecycle />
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
          <header className="topbar">
            <span className="topbar-brand" title={appConfig.description}>
              {appConfig.name}
            </span>
            <div className="topbar-search">
              <GeographicSearch />
            </div>
            <select className="map-view-select" aria-label="Main map view" value={view} onChange={event => useMapViewStore.getState().setView(event.target.value as 'globe' | 'windy')}>
              <option value="globe">3D Globe</option><option value="windy">Windy</option>
            </select>
            {view === 'globe' && <button className="weather-launch" onClick={() => useDashboardStore.getState().setPanel('layers')}>Weather layers</button>}
            <FeedStatus />
            <ReferenceClock compact />
          </header>
          <Toolbar />
          {panels.map((entry) => (
            <aside
              key={entry.id}
              className={`floating-panel${panel === entry.id ? ' open' : ''}`}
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
          {view === 'globe' && <><MapFocusBadge /><MapHazardControls /><MapEventPopup /><GlobeWeatherLegend /></>}
        </section>
      </main>
    </>
  )
}

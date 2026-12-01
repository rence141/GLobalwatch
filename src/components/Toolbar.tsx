import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  useDashboardStore,
  type WorkspaceTab,
} from '../store/dashboardStore'
import { useMapViewStore } from '../store/mapViewStore'
import { appConfig } from '../config/app'
import { FeedStatus } from './FeedStatus'
import { ReferenceClock } from './ReferenceClock'
import { GeographicSearch } from './GeographicSearch'

const panels: { id: WorkspaceTab; label: string; icon: ReactNode }[] = [
  {
    id: 'overview',
    label: 'Monitor',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        <path d="M3 12h4l3-8 4 16 3-8h4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    ),
  },
  {
    id: 'layers',
    label: 'Layers',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        <path d="M12 3 3 8l9 5 9-5-9-5Z" strokeLinejoin="round" />
        <path d="m3 13 9 5 9-5" strokeLinejoin="round" />
      </svg>
    ),
  },
  {
    id: 'sources',
    label: 'Sources',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        <ellipse cx="12" cy="5.5" rx="7.5" ry="2.8" />
        <path d="M4.5 5.5v13c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8v-13" />
        <path d="M4.5 12c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8" />
      </svg>
    ),
  },
]

const globeIcon = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
    <circle cx="12" cy="12" r="9" />
    <path d="M3 12h18M12 3c2.5 2.6 3.8 5.7 3.8 9S14.5 18.4 12 21c-2.5-2.6-3.8-5.7-3.8-9S9.5 5.6 12 3Z" />
  </svg>
)

const windIcon = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
    <path d="M3 8h9a3 3 0 1 0-3-3M3 12h14a3 3 0 1 1-3 3M3 16h7a2.5 2.5 0 1 1-2.5 2.5" strokeLinecap="round" />
  </svg>
)

const searchIcon = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-3.8-3.8" strokeLinecap="round" />
  </svg>
)

const clockIcon = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3.5 2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

/** Left icon rail replacing the top navbar; panels still open one at a time. */
export function Toolbar() {
  const panel = useDashboardStore((state) => state.panel)
  const view = useMapViewStore((state) => state.view)
  const [searchOpen, setSearchOpen] = useState(false)
  const [clockOpen, setClockOpen] = useState(false)
  const rail = useRef<HTMLElement>(null)

  useEffect(() => {
    if (!searchOpen && !clockOpen) return
    const onDown = (event: MouseEvent) => {
      if (rail.current && !rail.current.contains(event.target as Node)) {
        setSearchOpen(false)
        setClockOpen(false)
      }
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setSearchOpen(false)
        setClockOpen(false)
      }
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [searchOpen, clockOpen])

  return (
    <nav className="tool-rail" aria-label="Workspace" ref={rail}>
      <span
        className="rail-brand"
        title={`${appConfig.name} — ${appConfig.description}`}
      >
        GW
      </span>
      {panels.map((item) => (
        <button
          key={item.id}
          className={`tool-button${panel === item.id ? ' active' : ''}`}
          aria-pressed={panel === item.id}
          title={item.label}
          aria-label={item.label}
          onClick={() =>
            useDashboardStore
              .getState()
              .setPanel(panel === item.id ? null : item.id)
          }
        >
          {item.icon}
          <span className="tool-label">{item.label}</span>
        </button>
      ))}
      <span className="rail-divider" aria-hidden="true" />
      <button
        className={`tool-button${searchOpen ? ' active' : ''}`}
        aria-expanded={searchOpen}
        aria-label="Place search"
        title="Search place or coordinates"
        onClick={() => {
          setClockOpen(false)
          setSearchOpen((value) => !value)
        }}
      >
        {searchIcon}
        <span className="tool-label">Search</span>
      </button>
      <button
        className="tool-button"
        aria-label={`Switch map view — currently ${view === 'windy' ? 'Windy' : '3D Globe'}`}
        title={`Map view: ${view === 'windy' ? 'Windy' : '3D Globe'} — click to switch`}
        onClick={() =>
          useMapViewStore
            .getState()
            .setView(view === 'windy' ? 'globe' : 'windy')
        }
      >
        {view === 'windy' ? windIcon : globeIcon}
        <span className="tool-label">{view === 'windy' ? 'Windy' : 'Globe'}</span>
      </button>
      <div className="rail-popover-slot">
        <FeedStatus compact />
      </div>
      <button
        className={`tool-button${clockOpen ? ' active' : ''}`}
        aria-expanded={clockOpen}
        aria-label="Reference time"
        title="Reference time"
        onClick={() => {
          setSearchOpen(false)
          setClockOpen((value) => !value)
        }}
      >
        {clockIcon}
        <span className="tool-label">Clock</span>
      </button>
      {clockOpen && (
        <div className="rail-popover clock-popover" role="dialog" aria-label="Reference time">
          <ReferenceClock compact />
          <p className="map-note">Device clock · data times shown per source.</p>
        </div>
      )}
      {searchOpen && (
        <div className="rail-popover search-popover" role="dialog" aria-label="Place search">
          <GeographicSearch />
        </div>
      )}
    </nav>
  )
}

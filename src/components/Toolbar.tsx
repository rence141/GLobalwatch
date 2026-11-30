import type { ReactNode } from 'react'
import { useDashboardStore, type WorkspaceTab } from '../store/dashboardStore'

const items: { id: WorkspaceTab; label: string; icon: ReactNode }[] = [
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

/** Vertical icon rail; exactly one floating panel may be open at a time. */
export function Toolbar() {
  const panel = useDashboardStore((state) => state.panel)
  return (
    <nav className="tool-rail" aria-label="Workspace panels">
      {items.map((item) => (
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
    </nav>
  )
}

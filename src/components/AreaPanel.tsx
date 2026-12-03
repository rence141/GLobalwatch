import { useEffect, useState } from 'react'
import { Crosshair, Map, MapPin, Search, Square } from 'lucide-react'
import {
  globalArea,
  useDashboardStore,
  type FocusArea,
} from '../store/dashboardStore'
import { loadSearchIndex, type SearchResult } from '../data/search'
import { CustomAreaForm } from './CustomAreaForm'
import { navigateTo } from '../cesium/navigation'
import { Icon } from './Icon'

function frameArea(area: FocusArea) {
  navigateTo({ type: 'bounds', ...area.bounds })
}

export function AreaPanel() {
  const dashboard = useDashboardStore()
  const { area } = dashboard
  const [countries, setCountries] = useState<SearchResult[]>([])
  const [sourceError, setSourceError] = useState(false)

  useEffect(() => {
    let active = true
    loadSearchIndex()
      .then((index) => {
        if (!active) return
        const countries = index
          .filter((entry) => entry.kind === 'countries')
          .sort((a, b) => a.name.localeCompare(b.name))
        setCountries(countries)
      })
      .catch(() => {
        if (active) setSourceError(true)
      })
    return () => {
      active = false
    }
  }, [])

  const choose = (next: FocusArea) => {
    dashboard.setArea(next)
    frameArea(next)
  }

  const selectedCountry = countries.find((entry) => entry.name === area.name)
  const referenceLabel =
    selectedCountry?.extent === 'land' ? 'Land' : 'EEZ'

  const areaType = area.origin === 'global'
    ? 'Global'
    : area.origin === 'custom'
      ? 'Custom'
      : referenceLabel

  return (
    <section
      id="monitor-area"
      className="panel-section icon-panel"
      aria-label="Area of interest"
    >
      <div className="section-heading icon-header">
        <div className="header-icon">
          <Icon icon={Map} size={20} />
        </div>
        <h2>Focus Area</h2>
        <span className="status-badge" data-status="active">
          {areaType}
        </span>
      </div>

      <div className="area-selector">
        <div className="select-wrapper">
          <Icon icon={Search} size={14} className="select-icon" />
          <select
            value={
              area.origin === 'global'
                ? 'global'
                : area.origin === 'custom'
                  ? 'custom'
                  : area.name
            }
            onChange={(event) => {
              if (event.target.value === 'global') {
                choose(globalArea)
                return
              }
              const country = countries.find(
                (entry) => entry.name === event.target.value,
              )
              if (country?.destination.type === 'bounds') {
                const { type: _type, ...bounds } = country.destination
                choose({ name: country.name, bounds, origin: 'reference' })
              }
            }}
            className="full-width icon-select"
            aria-label="Focus area"
          >
            <option value="global">Global overview</option>
            <option value="custom" disabled>
              Custom area
            </option>
            {countries.map((country) => (
              <option value={country.name} key={country.name}>
                {country.name}
                {country.extent === 'land' ? ' · land' : ' · EEZ'}
              </option>
            ))}
          </select>
        </div>
        {sourceError && (
          <small className="map-error">
            Country data unavailable
          </small>
        )}
      </div>

      <div className="action-grid">
        <button
          className="action-btn"
          onClick={() => frameArea(area)}
          title="Frame area"
        >
          <Icon icon={Crosshair} size={18} />
          <span>Frame</span>
        </button>
        <button
          className={`action-btn${dashboard.selecting ? ' active' : ''}`}
          onClick={() =>
            dashboard.selecting
              ? dashboard.cancelSelection()
              : dashboard.beginSelection()
          }
          title={dashboard.selecting ? 'Cancel selection' : 'Select on map'}
        >
          <Icon icon={dashboard.selecting ? Square : MapPin} size={18} />
          <span>{dashboard.selecting ? 'Cancel' : 'Select'}</span>
        </button>
      </div>

      <div className="toggle-row">
        <span className="toggle-label">
          <Icon icon={Map} size={14} />
          Boundary
        </span>
        <button
          className={`toggle${dashboard.showAreaOutline ? ' on' : ''}`}
          onClick={dashboard.toggleAreaOutline}
          aria-pressed={dashboard.showAreaOutline}
          aria-label="Show area boundary"
        />
      </div>

      {dashboard.selecting && (
        <div className="selection-prompt" role="status">
          <Icon icon={Crosshair} size={14} />
          <span>
            {dashboard.anchor
              ? 'Choose opposite corner'
              : 'Choose first corner'}
            {' '}· Esc cancels
          </span>
        </div>
      )}

      {dashboard.selectionError && (
        <div className="error-banner" role="status">
          <span>{dashboard.selectionError}</span>
        </div>
      )}

      <details className="custom-area-details">
        <summary>Custom bounds</summary>
        <CustomAreaForm
          key={area.name + JSON.stringify(area.bounds)}
          area={area}
          onApply={choose}
        />
      </details>

      <p className="map-note compact">
        EEZ = Marine Regions reference
      </p>
    </section>
  )
}

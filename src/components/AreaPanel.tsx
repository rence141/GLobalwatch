import { useEffect, useState } from 'react'
import {
  globalArea,
  useDashboardStore,
  type FocusArea,
} from '../store/dashboardStore'
import { loadSearchIndex, type SearchResult } from '../data/search'
import { CustomAreaForm } from './CustomAreaForm'
import { navigateTo } from '../cesium/navigation'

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
    selectedCountry?.extent === 'land' ? 'Land extent' : 'EEZ extent'
  return (
    <section
      id="monitor-area"
      className="panel-section"
      aria-label="Area of interest"
    >
      <div className="section-heading">
        <h2>Area of interest</h2>
        <span className="status-tag">
          {area.origin === 'reference'
            ? referenceLabel
            : area.origin === 'custom'
              ? 'Custom extent'
              : 'Global'}
        </span>
      </div>
      <label htmlFor="country-focus">Country EEZ / global overview</label>
      <select
        id="country-focus"
        className="full-width"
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
      {sourceError && (
        <small className="map-error">
          Country references unavailable. Use custom bounds or map selection.
        </small>
      )}
      <div className="button-row">
        <button className="btn" onClick={() => frameArea(area)}>
          Frame area
        </button>
        <button
          className={`btn${dashboard.selecting ? ' active' : ''}`}
          aria-pressed={dashboard.selecting}
          onClick={() =>
            dashboard.selecting
              ? dashboard.cancelSelection()
              : dashboard.beginSelection()
          }
        >
          {dashboard.selecting ? 'Cancel selection' : 'Select on map'}
        </button>
      </div>
      <div className="settings-row">
        <label htmlFor="area-outline">Show area boundary</label>
        <button
          id="area-outline"
          aria-label="Show area boundary including EEZ waters"
          aria-pressed={dashboard.showAreaOutline}
          className={`toggle${dashboard.showAreaOutline ? ' on' : ''}`}
          onClick={dashboard.toggleAreaOutline}
        />
      </div>
      <p className="map-note">
        The boundary includes EEZ reference waters where available; it is a
        report filter, not a legal maritime boundary.
      </p>
      {dashboard.selecting && (
        <p role="status" className="selection-prompt">
          {dashboard.anchor
            ? 'Choose the opposite corner.'
            : 'Choose the first corner on the map.'}{' '}
          Escape cancels.
        </p>
      )}
      {dashboard.selectionError && (
        <p role="status" className="map-error">
          {dashboard.selectionError}
        </p>
      )}
      <p className="map-note">
        Country frames use Marine Regions EEZ reference boundaries where
        available; landlocked states use their land extent. Country EEZ
        polygons and custom bounds filter reports and are not legal maritime
        boundaries.
      </p>
      <CustomAreaForm
        key={area.name + JSON.stringify(area.bounds)}
        area={area}
        onApply={choose}
      />
    </section>
  )
}

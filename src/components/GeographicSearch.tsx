import { useEffect, useState } from 'react'
import { loadSearchIndex, type SearchResult } from '../data/search'
import { navigateTo } from '../cesium/navigation'

export function GeographicSearch() {
  const [index, setIndex] = useState<SearchResult[]>([])
  const [query, setQuery] = useState('')
  const [state, setState] = useState('loading')
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    loadSearchIndex()
      .then((result) => {
        if (active) {
          setIndex(result)
          setState('ready')
        }
      })
      .catch(() => {
        if (active) setState('error')
      })
    return () => {
      active = false
    }
  }, [])
  const matches = query.trim()
    ? index
        .filter((result) =>
          `${result.name} ${result.iata ?? ''}`
            .toLowerCase()
            .includes(query.trim().toLowerCase()),
        )
        .slice(0, 6)
    : []
  function go() {
    if (!query.includes(',')) {
      if (matches[0]) navigateTo(matches[0].destination)
      return
    }
    const parts = query.split(',').map((value) => value.trim())
    const [latitude, longitude] = parts.map(Number)
    if (
      parts.length !== 2 ||
      parts.some((value) => !value) ||
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      Math.abs(latitude) > 90 ||
      Math.abs(longitude) > 180
    ) {
      setError('Enter latitude, longitude (−90…90, −180…180).')
      return
    }
    setError('')
    navigateTo({ type: 'point', longitude, latitude })
  }
  return (
    <section className="panel-section search-panel" aria-label="Place search">
      <label htmlFor="geo-search">Find a place or coordinates</label>
      <form
        className="search-form"
        onSubmit={(event) => {
          event.preventDefault()
          go()
        }}
      >
        <input
          id="geo-search"
          placeholder="Manila, MNL or 14.6, 121.0"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value)
            setError('')
          }}
        />
        <button className="btn" type="submit" style={{ flex: 'none' }}>
          GO
        </button>
      </form>
      {state === 'loading' && <small role="status">Loading place index…</small>}
      {state === 'error' && (
        <small role="status">
          Place index unavailable. Coordinates still work.
        </small>
      )}
      {error && (
        <small className="map-error" role="status">
          {error}
        </small>
      )}
      <div className="search-results">
        {matches.map((result, index) => (
          <button
            key={`${result.kind}-${index}`}
            onClick={() => navigateTo(result.destination)}
          >
            {result.name}
            <small>{result.kind}</small>
          </button>
        ))}
      </div>
      {state === 'ready' &&
        query.trim() &&
        !query.includes(',') &&
        matches.length === 0 && (
          <small>No matching places in the local dataset.</small>
        )}
    </section>
  )
}

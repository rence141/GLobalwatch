import { useState } from 'react'
import { isBounds } from '../data/area'
import type { FocusArea } from '../store/dashboardStore'

export function CustomAreaForm({
  area,
  onApply,
}: {
  area: FocusArea
  onApply: (area: FocusArea) => void
}) {
  const [error, setError] = useState('')
  const [draft, setDraft] = useState({
    name: area.name,
    west: String(area.bounds.west),
    south: String(area.bounds.south),
    east: String(area.bounds.east),
    north: String(area.bounds.north),
  })
  return (
    <details className="custom-area">
      <summary>Custom regional bounds</summary>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          const bounds = {
            west: Number(draft.west),
            south: Number(draft.south),
            east: Number(draft.east),
            north: Number(draft.north),
          }
          if (
            !draft.name.trim() ||
            [draft.west, draft.south, draft.east, draft.north].some(
              (value) => !value.trim(),
            ) ||
            !isBounds(bounds)
          ) {
            setError(
              'Use valid longitude/latitude bounds with south below north and different west/east values.',
            )
            return
          }
          setError('')
          onApply({ name: draft.name, bounds, origin: 'custom' })
        }}
      >
        <label htmlFor="area-name">Area name</label>
        <input
          id="area-name"
          maxLength={80}
          value={draft.name}
          onChange={(event) => setDraft({ ...draft, name: event.target.value })}
        />
        <div className="bounds-grid">
          {(['west', 'south', 'east', 'north'] as const).map((key) => (
            <label key={key}>
              {key}
              <input
                aria-label={`Area ${key}`}
                type="number"
                step="any"
                min={key === 'west' || key === 'east' ? -180 : -90}
                max={key === 'west' || key === 'east' ? 180 : 90}
                value={draft[key]}
                onChange={(event) =>
                  setDraft({ ...draft, [key]: event.target.value })
                }
              />
            </label>
          ))}
        </div>
        <p className="map-note">
          Longitude ±180°, latitude ±90°. West greater than east crosses the
          date line.
        </p>
        {error && (
          <p role="status" className="map-error">
            {error}
          </p>
        )}
        <button className="btn full-width" type="submit">
          Apply area
        </button>
      </form>
    </details>
  )
}

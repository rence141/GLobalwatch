import { useEffect, useRef, useState } from 'react'
import { useProviderStore } from '../store/providerStore'
import { providers, type ProviderId } from '../data/providers'

function stateLabel(
  state: string | undefined,
  kind: string | undefined,
): string {
  if (!state) return 'Not requested'
  if (state === 'loading') return 'Loading'
  if (state === 'cached')
    return kind === 'estimate' ? 'Cached reports' : 'Cached reference'
  if (state === 'error') return 'Unavailable'
  if (kind === 'observation' || kind === 'estimate') return 'Reports retrieved'
  if (kind === 'reference') return 'Reference loaded'
  return 'Tiles received'
}

/** Compact feed-health indicator for the tool rail; click opens provider detail. */
export function FeedStatus({ compact = false }: { compact?: boolean }) {
  const connections = useProviderStore((state) => state.connections)
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (event: MouseEvent) => {
      if (root.current && !root.current.contains(event.target as Node))
        setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const entries = Object.entries(connections) as [
    ProviderId,
    (typeof connections)[ProviderId] & object,
  ][]
  const errors = entries.filter(([, c]) => c.state === 'error').length
  const loading = entries.filter(([, c]) => c.state === 'loading').length
  const tone = errors
    ? 'error'
    : loading
      ? 'loading'
      : entries.length
        ? 'ready'
        : 'idle'

  return (
    <div className={`feed-status${compact ? ' rail' : ''}`} ref={root}>
      <button
        className={`feed-status-button tone-${tone}${compact ? ' icon-only' : ''}`}
        aria-expanded={open}
        aria-haspopup="true"
        aria-label={
          compact
            ? `Data feed status: ${
                errors
                  ? `${errors} feed${errors === 1 ? '' : 's'} degraded`
                  : loading
                    ? 'Feeds loading'
                    : entries.length
                      ? 'Feeds live'
                      : 'No feeds'
              }`
            : undefined
        }
        onClick={() => setOpen((value) => !value)}
        title="Data feed status"
      >
        <span className="feed-dot" aria-hidden="true" />
        {!compact && (
          <span className="feed-status-label">
            {errors
              ? `${errors} feed${errors === 1 ? '' : 's'} degraded`
              : loading
                ? 'Feeds loading'
                : entries.length
                  ? 'Feeds live'
                  : 'No feeds'}
          </span>
        )}
      </button>
      {open && (
        <div
          className={`feed-popover${compact ? ' rail' : ''}`}
          role="dialog"
          aria-label="Provider health"
        >
          {entries.length === 0 && (
            <p className="map-note">No provider connections reported yet.</p>
          )}
          {entries.map(([id, connection]) => {
            const provider = providers[id]
            return (
              <div className="feed-row" key={id}>
                <span className={`feed-row-dot state-${connection.state}`} />
                <span className="feed-row-name">
                  {provider?.name ?? id}
                  <small>{stateLabel(connection.state, provider?.kind)}</small>
                </span>
                <span className="feed-row-time">
                  {connection.retrievedAt
                    ? new Date(connection.retrievedAt)
                        .toISOString()
                        .slice(0, 16)
                        .replace('T', ' ')
                    : '—'}
                </span>
              </div>
            )
          })}
          <p className="map-note">
            Connection states describe availability, not hazard levels.
          </p>
        </div>
      )}
    </div>
  )
}

import { providers } from '../data/providers'
import { useProviderStore } from '../store/providerStore'

export function SourcePanel() {
  const connections = useProviderStore((s) => s.connections)
  return (
    <section className="panel-section" aria-label="Data sources">
      <div className="panel-title">Data sources</div>
      <p className="map-note">
        Connection status is separate from observation freshness. Missing data
        does not indicate safe conditions.
      </p>
      {Object.entries(providers).map(([id, provider]) => {
        const connection = connections[id as keyof typeof providers]
        const label = !connection
          ? 'Not requested'
          : connection.state === 'loading'
            ? 'Loading'
            : connection.state === 'cached'
              ? provider.kind === 'estimate'
                ? 'Cached reports'
                : 'Cached reference'
              : connection.state === 'error'
                ? 'Unavailable'
                : provider.kind === 'observation' ||
                    provider.kind === 'estimate'
                  ? 'Reports retrieved'
                  : provider.kind === 'reference'
                    ? 'Reference loaded'
                    : 'Tiles received'
        return (
          <details className="source-item" key={id}>
            <summary>
              {provider.name}
              <span className={`source-state ${connection?.state ?? 'idle'}`}>
                {label}
              </span>
            </summary>
            <p>
              <a href={provider.sourceUrl} target="_blank" rel="noreferrer">
                {provider.organization}
              </a>{' '}
              · {provider.kind}
            </p>
            <p>{provider.attribution}</p>
            <p>
              {provider.kind === 'observation'
                ? 'Event occurrence times are shown with each report.'
                : 'Observation time: not provided'}
            </p>
            {connection?.generatedAt != null && (
              <p>
                Feed generated: {new Date(connection.generatedAt).toISOString()}
              </p>
            )}
            {connection?.retrievedAt != null && (
              <p>Retrieved: {new Date(connection.retrievedAt).toISOString()}</p>
            )}
            {connection?.message && <p role="status">{connection.message}</p>}
            <p>{provider.limitation}</p>
          </details>
        )
      })}
    </section>
  )
}

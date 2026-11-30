import { useEffect, useState } from 'react'
import { useProviderStore } from '../store/providerStore'
import { providers, type ProviderId } from '../data/providers'
import { appConfig } from '../config/app'

const SETTLED = new Set(['ready', 'cached', 'error'])
const BASEMAP_IDS: ProviderId[] = ['earth', 'street']
const MIN_VISIBLE_MS = 900

function providerLabel(id: ProviderId): string {
  return providers[id]?.name ?? id
}

/**
 * Full-screen boot loader. Visible until the base imagery settles; feed
 * layers keep loading in the background and are listed as pending. A hung
 * upstream cannot trap the screen — basemap providers have deadlines, and a
 * hard timeout force-hides the overlay.
 */
export function LoadingScreen() {
  const connections = useProviderStore((state) => state.connections)
  const [hidden, setHidden] = useState(false)

  const basemapSettled = BASEMAP_IDS.every((id) => {
    const state = connections[id]?.state
    return state !== undefined && SETTLED.has(state)
  })
  const pending = (Object.keys(connections) as ProviderId[])
    .filter((id) => connections[id]?.state === 'loading')
    .map(providerLabel)

  useEffect(() => {
    if (hidden) return
    const minTimer = setTimeout(() => {
      // Force-hide fallback: never trap the user behind the loader.
      setHidden(true)
    }, 30_000)
    return () => clearTimeout(minTimer)
  }, [hidden])

  useEffect(() => {
    if (!basemapSettled || hidden) return
    const timer = setTimeout(() => setHidden(true), MIN_VISIBLE_MS)
    return () => clearTimeout(timer)
  }, [basemapSettled, hidden])

  if (hidden) return null

  return (
    <div className="loading-screen" role="status" aria-live="polite">
      <div className="loading-card">
        <div className="loading-brand">{appConfig.name}</div>
        <div className="loading-spinner" aria-hidden="true" />
        <p className="loading-title">
          {basemapSettled ? 'Loading live feeds…' : 'Loading map…'}
        </p>
        {pending.length > 0 && (
          <ul className="loading-pending">
            {pending.slice(0, 6).map((name) => (
              <li key={name}>{name}</li>
            ))}
            {pending.length > 6 && <li>+{pending.length - 6} more</li>}
          </ul>
        )}
        <p className="loading-note">
          {appConfig.description} · Supplements official disaster advisories
        </p>
      </div>
    </div>
  )
}

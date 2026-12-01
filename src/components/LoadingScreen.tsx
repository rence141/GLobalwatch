import { useEffect, useState } from 'react'
import { useProviderStore } from '../store/providerStore'
import { MapLoadingStatus } from './MapLoadingStatus'

/** Loading screen that waits for both first frame and tile queue to empty. */
export function LoadingScreen() {
  const connections = useProviderStore((state) => state.connections)
  const [startedAt] = useState(() => performance.now())
  const [rendered, setRendered] = useState(false)
  const [tilesLoaded, setTilesLoaded] = useState(false)
  const [visible, setVisible] = useState(false)
  const [dismissed, setDismissed] = useState(false)
  const earthReady = connections.earth?.state === 'ready' || connections.earth?.state === 'cached'
  const effectiveTilesLoaded = tilesLoaded || earthReady
  const ready = rendered && effectiveTilesLoaded && ['ready', 'cached'].some(state =>
    connections.earth?.state === state || connections.street?.state === state,
  )
  useEffect(() => {
    if (dismissed) return
    const appear = setTimeout(() => setVisible(true), 300)
    const timeout = setTimeout(() => setDismissed(true), 15_000)
    const frame = setInterval(() => {
      if (performance.getEntriesByName('globalwatch:map-first-frame').some(mark => mark.startTime >= startedAt)) {
        setRendered(true)
        clearInterval(frame)
      }
    }, 150)
    return () => { clearTimeout(appear); clearTimeout(timeout); clearInterval(frame) }
  }, [startedAt, dismissed])
  useEffect(() => {
    // Subscribe to provider store changes
    const unsubscribe = useProviderStore.subscribe((state) => {
      if (state.connections.earth?.state === 'ready' || state.connections.earth?.state === 'cached') {
        setTilesLoaded(true)
      }
    })
    return unsubscribe
  }, [])
  useEffect(() => {
    if (!ready) return
    const timer = setTimeout(() => setDismissed(true), 600)
    return () => clearTimeout(timer)
  }, [ready])
  if (!visible || dismissed) return null
  return <MapLoadingStatus
    title={ready ? 'Your map is ready' : rendered ? 'Loading map tiles' : 'Preparing your globe'}
    detail={ready ? 'Explore the world. Reports update in the background.' : 'Waiting for satellite imagery and map tiles to load.'}
    complete={ready} onDismiss={() => setDismissed(true)}
  />
}

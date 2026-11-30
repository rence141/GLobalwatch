import { useEffect, useState } from 'react'
import { useProviderStore } from '../store/providerStore'
import { MapLoadingStatus } from './MapLoadingStatus'

/** Background feeds never gate access to the map. */
export function LoadingScreen() {
  const connections = useProviderStore((state) => state.connections)
  const [startedAt] = useState(() => performance.now())
  const [rendered, setRendered] = useState(false)
  const [visible, setVisible] = useState(false)
  const [dismissed, setDismissed] = useState(false)
  const ready = rendered && ['ready', 'cached'].some(state =>
    connections.earth?.state === state || connections.street?.state === state,
  )
  useEffect(() => {
    if (dismissed) return
    const appear = setTimeout(() => setVisible(true), 300)
    const timeout = setTimeout(() => setDismissed(true), 12_000)
    const frame = setInterval(() => {
      if (performance.getEntriesByName('globalwatch:map-first-frame').some(mark => mark.startTime >= startedAt)) {
        setRendered(true)
        clearInterval(frame)
      }
    }, 150)
    return () => { clearTimeout(appear); clearTimeout(timeout); clearInterval(frame) }
  }, [startedAt, dismissed])
  useEffect(() => {
    if (!ready) return
    const timer = setTimeout(() => setDismissed(true), 450)
    return () => clearTimeout(timer)
  }, [ready])
  if (!visible || dismissed) return null
  return <MapLoadingStatus
    title={ready ? 'Your map is ready' : rendered ? 'Adding map detail' : 'Preparing your globe'}
    detail={ready ? 'Explore the world. Reports update in the background.' : 'You can explore while the map comes into view.'}
    complete={ready} onDismiss={() => setDismissed(true)}
  />
}

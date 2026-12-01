import { useStreetViewStore } from '../store/streetViewStore'

export function StreetViewControl() {
  const { picking, point } = useStreetViewStore()
  if (!picking && !point) return null
  return <div className="street-view-card" role="status">
    <button aria-label="Close Street View" onClick={() => useStreetViewStore.setState({ picking: false, point: null })}>×</button>
    {picking ? <p>Tap a street on the map to choose a Street View location.</p> : point && <>
      <a target="_blank" rel="noopener noreferrer" href={`https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${point.latitude},${point.longitude}`}>Open Google Street View ↗</a>
      <p>Historical imagery, where available. It does not show current flooding.</p>
    </>}
  </div>
}

interface MapLoadingStatusProps {
  title: string
  detail: string
  complete?: boolean
  onDismiss?: () => void
}
export function MapLoadingStatus({ title, detail, complete = false, onDismiss }: MapLoadingStatusProps) {
  return <div className={`map-loading-status${complete ? ' complete' : ''}`} role="status" aria-live="polite">
    <div className="map-loading-symbol" aria-hidden="true">
      <svg viewBox="0 0 48 48" fill="none">
        <circle cx="24" cy="24" r="15" />
        <ellipse cx="24" cy="24" rx="7" ry="15" />
        <path d="M10 19h28M10 29h28" />
        <ellipse className="map-loading-orbit" cx="24" cy="24" rx="23" ry="8" transform="rotate(-35 24 24)" />
        <circle className="map-loading-beacon" cx="41" cy="12" r="2.5" />
      </svg>
    </div>
    <div className="map-loading-copy">
      <small>GLOBAL WATCH <span> / </span> MAP WORKSPACE</small>
      <strong>{title}</strong>
      <p>{detail}</p>
      <div className="map-loading-track" aria-hidden="true"><span /></div>
    </div>
    {onDismiss && <button className="map-loading-dismiss" aria-label="Dismiss map loading status" onClick={onDismiss}>×</button>}
  </div>
}

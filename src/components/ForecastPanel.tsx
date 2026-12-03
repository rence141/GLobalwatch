import { useEffect } from 'react'
import { Cloud, CloudRain, Sun, Thermometer, Wind, Droplets } from 'lucide-react'
import { useForecastStore } from '../store/forecastStore'
import { weatherLabel, compass } from '../data/forecast'
import { getViewer } from '../cesium/viewer'
import { Icon } from './Icon'

const REFRESH_MS = 30 * 60_000
const MOVE_DEBOUNCE_MS = 5000
const fmt = (value: number | null, digits = 0) =>
  value === null ? '—' : `${value.toFixed(digits)}°`

export function ForecastPanel() {
  const forecast = useForecastStore()

  useEffect(() => {
    const load = () => {
      if (document.visibilityState === 'visible')
        void useForecastStore.getState().refresh()
    }
    const initial = setTimeout(load, 1200)
    const timer = setInterval(load, REFRESH_MS)
    document.addEventListener('visibilitychange', load)
    const viewer = getViewer()
    let moveTimer: ReturnType<typeof setTimeout> | undefined
    const onMoveEnd = () => {
      clearTimeout(moveTimer)
      moveTimer = setTimeout(load, MOVE_DEBOUNCE_MS)
    }
    viewer?.camera.moveEnd.addEventListener(onMoveEnd)
    return () => {
      clearTimeout(initial)
      clearTimeout(moveTimer)
      clearInterval(timer)
      document.removeEventListener('visibilitychange', load)
      viewer?.camera.moveEnd.removeEventListener(onMoveEnd)
    }
  }, [])

  const data = forecast.forecast
  const current = data?.current

  const statusLabel = forecast.status === 'loading'
    ? 'Updating'
    : forecast.status === 'error'
      ? 'Error'
      : data
        ? 'Model'
        : 'Loading'

  const statusIcon = forecast.status === 'loading' ? Cloud : Sun

  return (
    <section
      id="monitor-forecast"
      className="panel-section icon-panel"
      aria-label="Weather forecast"
    >
      <div className="section-heading icon-header">
        <div className="header-icon">
          <Icon icon={Sun} size={20} />
        </div>
        <h2>Forecast</h2>
        <div className="status-badge" data-status={forecast.status === 'error' ? 'error' : forecast.status === 'loading' ? 'loading' : 'active'}>
          <Icon icon={statusIcon} size={12} />
          <span>{statusLabel}</span>
        </div>
      </div>

      {forecast.status === 'error' && (
        <div className="error-banner" role="status">
          <span>{forecast.error}. Coverage unknown.</span>
        </div>
      )}

      {data && current && (
        <>
          <div className="metadata-row">
            <span className="meta-item">
              <Icon icon={Thermometer} size={12} />
              {fmt(current.temperatureC)}C
            </span>
            <span className="meta-item">
              <Icon icon={Wind} size={12} />
              {current.windKmh === null ? '—' : Math.round(current.windKmh)} km/h
            </span>
            <span className="meta-item">
              <Icon icon={Droplets} size={12} />
              {current.humidity === null ? '—' : `${Math.round(current.humidity)}%`}
            </span>
          </div>

          <div className="forecast-current compact">
            <div className="current-temp">
              <strong>{fmt(current.temperatureC)}C</strong>
              <span>{weatherLabel(current.weatherCode)}</span>
            </div>
            <div className="current-details">
              <span>Feels {fmt(current.apparentC)}C</span>
              <span>{compass(current.windDirection)}</span>
              {current.precipitationMm ? (
                <span className="rain">
                  <Icon icon={CloudRain} size={12} />
                  {current.precipitationMm.toFixed(1)} mm
                </span>
              ) : null}
            </div>
          </div>

          <div className="forecast-days compact">
            {data.days.slice(0, 7).map((day) => (
              <div key={day.date} className="forecast-day compact">
                <span className="forecast-date">
                  {new Date(`${day.date}T00:00:00`).toLocaleDateString('en', {
                    weekday: 'short',
                    month: 'short',
                    day: 'numeric',
                  })}
                </span>
                <span className="forecast-cond">
                  {weatherLabel(day.weatherCode)}
                </span>
                <span className="forecast-temps">
                  {fmt(day.tempMaxC)} / {fmt(day.tempMinC)}
                </span>
                <span className="forecast-precip">
                  {day.precipitationMm ? `${day.precipitationMm.toFixed(1)} mm` : '—'}
                </span>
              </div>
            ))}
          </div>
        </>
      )}

      {!data && forecast.status !== 'error' && (
        <div className="empty-state small">
          <Icon icon={Cloud} size={20} className="empty-icon" />
          <p>Loading forecast…</p>
        </div>
      )}

      <details className="feed-details compact">
        <summary>Source & notes</summary>
        <p className="map-note">
          Open-Meteo model output — not official PAGASA forecast.
        </p>
        <div className="official-links compact">
          <a
            href="https://www.pagasa.dost.gov.ph/"
            target="_blank"
            rel="noreferrer"
          >
            PAGASA ↗
          </a>
          <a
            href="https://www.phivolcs.dost.gov.ph/"
            target="_blank"
            rel="noreferrer"
          >
            PHIVOLCS ↗
          </a>
        </div>
      </details>
    </section>
  )
}

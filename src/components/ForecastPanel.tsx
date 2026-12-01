import { useEffect } from 'react'
import { useForecastStore } from '../store/forecastStore'
import { weatherLabel, compass } from '../data/forecast'
import { getViewer } from '../cesium/viewer'

const REFRESH_MS = 30 * 60_000
const MOVE_DEBOUNCE_MS = 2500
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
    // Re-center the forecast when the user pans to a different region.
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
  return (
    <section
      id="monitor-forecast"
      className="panel-section"
      aria-label="Weather forecast"
    >
      <div className="section-heading">
        <h2>Weather forecast</h2>
        <span className="status-tag">
          {forecast.status === 'loading'
            ? 'Updating…'
            : forecast.status === 'error'
              ? 'Unavailable'
              : data
                ? 'Model output'
                : 'Not loaded'}
        </span>
      </div>
      {forecast.status === 'error' && (
        <p role="status" className="map-error">
          {forecast.error}. Forecast coverage unknown.
        </p>
      )}
      {data && current && (
        <>
          <p className="map-note">
            {data.latitude.toFixed(2)}°, {data.longitude.toFixed(2)}° ·{' '}
            {weatherLabel(current.weatherCode)} · model time{' '}
            {current.time?.replace('T', ' ').slice(0, 16) ?? 'unknown'} (
            {data.timezone})
          </p>
          <div className="forecast-current">
            <strong>{fmt(current.temperatureC)}C</strong>
            <span>
              feels {fmt(current.apparentC)}C · humidity{' '}
              {current.humidity === null ? '—' : `${Math.round(current.humidity)}%`}{' '}
              · wind {current.windKmh === null ? '—' : Math.round(current.windKmh)}{' '}
              km/h {compass(current.windDirection)}
              {current.precipitationMm
                ? ` · rain ${current.precipitationMm.toFixed(1)} mm`
                : ''}
            </span>
          </div>
          <div className="forecast-days">
            {data.days.slice(0, 7).map((day) => (
              <div key={day.date} className="forecast-day">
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
                  {day.precipitationMm
                    ? `${day.precipitationMm.toFixed(1)} mm`
                    : '—'}
                </span>
              </div>
            ))}
          </div>
        </>
      )}
      {!data && forecast.status !== 'error' && (
        <p className="map-note">Retrieving model forecast for the map view…</p>
      )}
      <p className="map-note">
        Open-Meteo model output for the current map center. Not an official
        PAGASA forecast, warning, or rainfall advisory.
      </p>
      <nav className="official-links" aria-label="Official Philippine advisory sources">
        <a
          href="https://www.pagasa.dost.gov.ph/"
          target="_blank"
          rel="noreferrer"
        >
          PAGASA weather & cyclone bulletins ↗
        </a>
        <a
          href="https://www.phivolcs.dost.gov.ph/"
          target="_blank"
          rel="noreferrer"
        >
          PHIVOLCS earthquake & volcanic advisories ↗
        </a>
      </nav>
    </section>
  )
}

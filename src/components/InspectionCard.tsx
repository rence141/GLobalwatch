import { useEffect, useRef, type CSSProperties } from 'react'
import { formatCoord, formatUtc } from '../inspection/geo'
import { INSPECTION_MODE_ORDER, INSPECTION_MODES } from '../inspection/modes'
import type {
  InspectionChart,
  InspectionMode,
  InspectionStatus,
  InformationKind,
} from '../inspection/types'
import { useInspectionStore } from '../store/inspectionStore'

const KIND_LABELS: Record<InformationKind, string> = {
  observed: 'Observed',
  model: 'Model',
  forecast: 'Forecast',
  reference: 'Reference',
  estimated: 'Estimated',
  reported: 'Reported',
}

const STATUS_LABELS: Record<InspectionStatus, string> = {
  loading: 'Loading',
  ready: 'Ready',
  stale: 'Stale',
  unavailable: 'Unavailable',
  error: 'Error',
}

function ModeIcon({ mode, size = 16 }: { mode: InspectionMode; size?: number }) {
  const common = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.7,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
  }
  switch (mode) {
    case 'satellite':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="8.5" />
          <path d="M3.5 12h17M12 3.5c2.4 2.3 3.6 5.1 3.6 8.5s-1.2 6.2-3.6 8.5c-2.4-2.3-3.6-5.1-3.6-8.5S9.6 5.8 12 3.5Z" />
        </svg>
      )
    case 'clouds':
      return (
        <svg {...common}>
          <path d="M7 18h9.5a3.5 3.5 0 0 0 .4-7 5.5 5.5 0 0 0-10.5 1.4A3.4 3.4 0 0 0 7 18Z" />
          <path d="M8 21h8" />
        </svg>
      )
    case 'terrain':
      return (
        <svg {...common}>
          <path d="m3 19 6.2-10 4 6 2.3-3.4L21 19H3Z" />
          <path d="m8 13 1.2-2 1.3 2" />
        </svg>
      )
    case 'street':
      return (
        <svg {...common}>
          <path d="M4 21 9 3M20 21 15 3M12 5v2M12 11v2M12 17v2" />
        </svg>
      )
    case 'flood':
      return (
        <svg {...common}>
          <path d="M3 9c2 0 2-1.5 4-1.5S9 9 11 9s2-1.5 4-1.5S17 9 19 9s2-1.5 2-1.5" />
          <path d="M3 14c2 0 2-1.5 4-1.5S9 14 11 14s2-1.5 4-1.5S17 14 19 14s2-1.5 2-1.5" />
          <path d="M3 19c2 0 2-1.5 4-1.5S9 19 11 19s2-1.5 4-1.5S17 19 19 19s2-1.5 2-1.5" />
        </svg>
      )
    case 'weather':
      return (
        <svg {...common}>
          <circle cx="8" cy="8" r="3.2" />
          <path d="M8 2.5v1M8 12.5v1M2.5 8h1M12.5 8h1M4.1 4.1l.7.7M11.2 11.2l.7.7M11.9 4.1l-.7.7M4.8 11.2l-.7.7" />
          <path d="M13 20h6a2.5 2.5 0 0 0 .2-5 4 4 0 0 0-7.7 1A2.5 2.5 0 0 0 13 20Z" />
        </svg>
      )
    case 'seismic':
      return (
        <svg {...common}>
          <path d="M2 12h3l2-6 4 12 2.5-8 2 4H22" />
        </svg>
      )
  }
  return null
}

function StatusPill({ status }: { status: InspectionStatus }) {
  return (
    <span className={`inspection-status inspection-status-${status}`}>
      {STATUS_LABELS[status]}
    </span>
  )
}

function Chart({ chart }: { chart: InspectionChart }) {
  const values = chart.values.filter((value) => Number.isFinite(value))
  if (!values.length) return null
  const min = chart.kind === 'elevation' ? chart.min : 0
  const max =
    chart.kind === 'elevation' ? chart.max : Math.max(1, ...values)
  const range = Math.max(1, max - min)
  const caption =
    chart.kind === 'elevation'
      ? 'Elevation profile'
      : chart.kind === 'river'
        ? 'River discharge'
        : chart.label
  const unit = chart.unit
  return (
    <figure className={`inspection-chart inspection-chart-${chart.kind}`}>
      <figcaption>
        <span>{caption}</span>
        <small>{unit}</small>
      </figcaption>
      <div
        className="inspection-bars"
        role="img"
        aria-label={`${caption} in ${unit}`}
      >
        {values.map((value, index) => (
          <span
            key={`${index}-${value}`}
            className="inspection-bar"
            style={{
              height: `${Math.max(4, ((value - min) / range) * 100)}%`,
            }}
            title={`${chart.kind === 'river' || chart.kind === 'daily' ? chart.labels[index] ?? '' : ''} ${value.toFixed(chart.kind === 'elevation' ? 0 : 1)} ${unit}`}
          />
        ))}
      </div>
      <div className="inspection-chart-axis">
        <span>
          {chart.kind === 'elevation'
            ? chart.startLabel
            : chart.labels[0] ?? ''}
        </span>
        {chart.kind === 'elevation' && (
          <span>
            {chart.min.toFixed(0)}–{chart.max.toFixed(0)} m
          </span>
        )}
        <span>
          {chart.kind === 'elevation'
            ? chart.endLabel
            : chart.labels.at(-1) ?? ''}
        </span>
      </div>
    </figure>
  )
}

export function InspectionCard() {
  const open = useInspectionStore((state) => state.open)
  const point = useInspectionStore((state) => state.point)
  const mode = useInspectionStore((state) => state.mode)
  const card = useInspectionStore((state) => state.card)
  const place = useInspectionStore((state) => state.place)
  const placeStatus = useInspectionStore((state) => state.placeStatus)
  const supplements = useInspectionStore((state) => state.supplements)
  const status = useInspectionStore((state) => state.status)
  const error = useInspectionStore((state) => state.error)
  const setMode = useInspectionStore((state) => state.setMode)
  const retry = useInspectionStore((state) => state.retry)
  const close = useInspectionStore((state) => state.close)
  const bodyRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (bodyRef.current) bodyRef.current.scrollTop = 0
  }, [point?.latitude, point?.longitude, mode])

  if (!open || !point) return null
  const activeMode = mode ?? 'street'
  const definition = INSPECTION_MODES[activeMode]
  const title =
    place?.name ??
    point.label ??
    card?.title ??
    (placeStatus === 'loading' ? 'Locating…' : 'Selected location')
  const subtitle =
    place?.displayName ??
    card?.subtitle ??
    `${formatCoord(point.latitude, point.longitude)}${
      point.height === null ? '' : ` · ${Math.round(point.height)} m`
    }`
  const source = card?.source
  const showLoading = !card && status === 'loading'
  const showUnavailable = !card && status === 'unavailable'
  const showError = !card && status === 'error'

  return (
    <section
      className="inspection-card"
      style={{ '--inspection-accent': definition.accent } as CSSProperties}
      aria-label="Location inspection"
    >
      <header className="inspection-head">
        <div className="inspection-heading">
          <span className="inspection-kicker">
            <ModeIcon mode={activeMode} />
            {definition.label}
          </span>
          <h2>{title}</h2>
          <p>{subtitle}</p>
        </div>
        <button
          className="inspection-close"
          aria-label="Close inspection"
          onClick={close}
        >
          ×
        </button>
      </header>

      <nav className="inspection-modes" aria-label="Analysis mode">
        {INSPECTION_MODE_ORDER.map((entry) => (
          <button
            key={entry}
            aria-pressed={entry === activeMode}
            title={INSPECTION_MODES[entry].description}
            onClick={() => setMode(entry)}
          >
            <ModeIcon mode={entry} size={14} />
            <span>{INSPECTION_MODES[entry].short}</span>
          </button>
        ))}
      </nav>

      <div className="inspection-body" ref={bodyRef}>
        {showLoading && (
          <div className="inspection-loading" role="status">
            <span className="inspection-spinner" />
            <div>
              <strong>Loading {definition.short.toLowerCase()} context</strong>
              <p>
                Requesting {definition.description.toLowerCase()} for{' '}
                {formatCoord(point.latitude, point.longitude)}.
              </p>
            </div>
          </div>
        )}

        {showError && (
          <div className="inspection-state inspection-state-error" role="alert">
            <strong>Analysis unavailable</strong>
            <p>{error || 'The source request failed.'}</p>
            <button onClick={retry}>Try again</button>
          </div>
        )}

        {showUnavailable && (
          <div className="inspection-state" role="status">
            <strong>No data for this location</strong>
            <p>{error || 'The selected analysis has no coverage here.'}</p>
            <button onClick={retry}>Check again</button>
          </div>
        )}

        {card && (
          <>
            <div className="inspection-status-line">
              <StatusPill status={card.status} />
              <span className={`inspection-kind inspection-kind-${card.source.kind}`}>
                {KIND_LABELS[card.source.kind]}
              </span>
              <span className="inspection-observed">
                {card.source.observedLabel}
              </span>
            </div>

            {card.status === 'stale' && (
              <p className="inspection-banner">
                Retained source data. A fresh request failed; values may be
                outdated.
              </p>
            )}
            {card.status === 'error' && (
              <p className="inspection-banner inspection-banner-error">
                {card.error || 'The source request failed.'}{' '}
                <button onClick={retry}>Retry</button>
              </p>
            )}

            {card.metrics.length > 0 && (
              <div className="inspection-metrics">
                {card.metrics.map((metric) => (
                  <div
                    key={metric.label}
                    className={`inspection-metric tone-${metric.tone ?? 'default'}`}
                  >
                    <span>{metric.label}</span>
                    <strong>{metric.value}</strong>
                    {metric.detail && <small>{metric.detail}</small>}
                  </div>
                ))}
              </div>
            )}

            {card.chart && <Chart chart={card.chart} />}

            {card.sections.map((section) => (
              <section className="inspection-section" key={section.title}>
                <h3>{section.title}</h3>
                <dl>
                  {section.rows.map((row, index) => (
                    <div key={`${row.label}-${index}`}>
                      <dt>{row.label}</dt>
                      <dd>
                        {row.value}
                        {row.detail && <small>{row.detail}</small>}
                      </dd>
                    </div>
                  ))}
                </dl>
                {section.note && <p>{section.note}</p>}
              </section>
            ))}

            {supplements.length > 0 && (
              <section className="inspection-supplements">
                <h3>Also active here</h3>
                <div>
                  {supplements.map((supplement) => (
                    <button
                      key={supplement.mode}
                      onClick={() => setMode(supplement.mode)}
                      title={`Switch to ${INSPECTION_MODES[supplement.mode].label}`}
                    >
                      <span>
                        <ModeIcon mode={supplement.mode} size={14} />
                        {INSPECTION_MODES[supplement.mode].short}
                      </span>
                      <strong>{supplement.summary}</strong>
                      <StatusPill status={supplement.status} />
                    </button>
                  ))}
                </div>
              </section>
            )}

            {card.note && <p className="inspection-note">{card.note}</p>}

            <details className="inspection-details">
              <summary>Technical metadata &amp; source</summary>
              <dl>
                {card.metadata.map((row, index) => (
                  <div key={`${row.label}-${index}`}>
                    <dt>{row.label}</dt>
                    <dd>{row.value}</dd>
                  </div>
                ))}
              </dl>
              {source && (
                <>
                  <p className="inspection-source-name">{source.name}</p>
                  <p>{source.attribution}</p>
                  <p>{source.limitations}</p>
                  <p className="inspection-source-times">
                    {source.observedAt !== null &&
                      `Observed ${formatUtc(source.observedAt)} · `}
                    {source.retrievedAt !== null &&
                      `Retrieved ${formatUtc(source.retrievedAt)}`}
                  </p>
                  {source.url && (
                    <a href={source.url} target="_blank" rel="noreferrer">
                      Original source ↗
                    </a>
                  )}
                </>
              )}
            </details>

            <footer className="inspection-footer">
              <span>
                {source?.attribution ?? 'Source attribution unavailable'}
              </span>
              {source?.retrievedAt !== null && source?.retrievedAt !== undefined && (
                <small>Retrieved {formatUtc(source.retrievedAt)}</small>
              )}
            </footer>
          </>
        )}
      </div>
    </section>
  )
}

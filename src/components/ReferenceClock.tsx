import { useEffect, useState } from 'react'

const utc = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'medium',
  timeStyle: 'medium',
  timeZone: 'UTC',
  hourCycle: 'h23',
})
const philippines = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'medium',
  timeStyle: 'medium',
  timeZone: 'Asia/Manila',
  hourCycle: 'h23',
})

export function ReferenceClock({ compact = false }: { compact?: boolean }) {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(timer)
  }, [])
  if (compact)
    return (
      <time
        className="topbar-clock"
        dateTime={now.toISOString()}
        title={`UTC ${utc.format(now)} · Philippine Time ${philippines.format(now)}`}
      >
        UTC {utc.format(now).slice(-8)} · PHT{' '}
        {philippines.format(now).slice(-8)}
      </time>
    )
  return (
    <section className="panel-section" aria-label="Reference time">
      <div className="panel-title">Reference time</div>
      <span className="clock-label">UTC</span>
      <time dateTime={now.toISOString()}>{utc.format(now)}</time>
      <span className="clock-label">Philippine Standard Time · UTC+8</span>
      <time dateTime={now.toISOString()}>{philippines.format(now)}</time>
      <p className="map-note">
        Device clock. Data observation times are shown separately.
      </p>
    </section>
  )
}

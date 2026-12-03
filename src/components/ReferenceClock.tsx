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

function useNow() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(timer)
  }, [])
  return now
}

/** Floating UTC chip on the map; PHT shown on hover via title. */
export function MapClock() {
  const now = useNow()
  return (
    <time
      className="map-clock"
      dateTime={now.toISOString()}
      title={`UTC ${utc.format(now)} · Philippine Time ${philippines.format(now)}`}
    >
      UTC {utc.format(now).slice(-8)}
    </time>
  )
}

import { useEffect, useState } from 'react'

export function RuntimeNotice() {
  const [message, setMessage] = useState('')
  useEffect(() => {
    const error = () =>
      setMessage(
        'An application operation failed. Data may be unavailable; reload to retry.',
      )
    window.addEventListener('error', error)
    window.addEventListener('unhandledrejection', error)
    return () => {
      window.removeEventListener('error', error)
      window.removeEventListener('unhandledrejection', error)
    }
  }, [])
  return message ? (
    <div className="runtime-notice" role="alert">
      {message}
      <button onClick={() => setMessage('')}>Dismiss</button>
    </div>
  ) : null
}

import { Component, type ReactNode } from 'react'

export class ErrorBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch(error: Error) {
    console.error('[GLOBAL WATCH]', error)
  }
  render() {
    if (this.state.failed)
      return (
        <div className="app-failure" role="alert">
          <h1>Workspace unavailable</h1>
          <p>
            The application could not initialize. Reload to retry; geographic
            and observation data may be unavailable.
          </p>
          <button className="btn" onClick={() => location.reload()}>
            Reload application
          </button>
        </div>
      )
    return this.props.children
  }
}

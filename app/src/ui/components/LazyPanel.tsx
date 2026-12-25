import { Component, Suspense, type ReactNode } from 'react'

/** For a panel whose code loads when it is first shown. If that fails (offline, or a new version was just published), only the panel says so. */
export class LazyPanel extends Component<{ loading: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError = () => ({ failed: true })
  render() {
    if (!this.state.failed) return <Suspense fallback={this.props.loading}>{this.props.children}</Suspense>
    return (
      <div className="card space-y-3 p-5" role="alert">
        <p className="text-sm text-mute">This part of the page could not be loaded. Check your connection, then reload.</p>
        <button className="btn btn-sm" onClick={() => location.reload()}>Reload</button>
      </div>
    )
  }
}

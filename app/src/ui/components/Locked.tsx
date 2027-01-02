import { go } from '../../stores/nav'
import { useSync } from '../../stores/sync'
import { Empty } from './parts'

/** Holdings and trades are private, so they wait until the app is properly locked. `known`: the server has said it is not. */
export function Locked({ known, what }: { known: boolean; what: 'holdings' | 'trades' }) {
  const status = useSync(s => s.status)
  if (!known && (status === 'off' || status === 'syncing')) return <p className="text-quiet">Checking…</p>
  return (
    <Empty title={known ? `One step before your ${what}` : `Sign in to see your ${what}`}>
      {known ? `Your ${what} are private, so signing in must first need a 6-digit code as well as the password. The steps are in the README, under "The 6-digit code".`
        : 'They are kept in your private database, and are the same on all your devices.'}
      {!known && <div className="mt-4"><button className="btn btn-primary" onClick={() => go('settings', 'devices')}>Your devices</button></div>}
    </Empty>
  )
}

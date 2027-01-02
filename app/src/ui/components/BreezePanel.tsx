import { useEffect, useState } from 'react'
import { disconnect, signInTo } from '../../stores/app'
import { useLogin } from '../../stores/connection'
import { loadMarket, useLive } from '../../stores/live'
import { runBreezeDiagnostics, type DiagStep } from '../../providers/breeze/diagnostics'
import { beginLogin, breezeRedirectUri, exchangeSession, helperInfo, type BreezeSession, type HelperInfo } from '../../providers/breeze/session'
import { dateTime } from '../format'
import { useAuth } from '../../market/auth'
import { SignIn } from './SignIn'
import { TradesCheck } from './TradesCheck'

const dotClass = (s: DiagStep['status']) => (s === 'ok' ? 'bg-up/20 text-up' : s === 'fail' ? 'bg-down/15 text-down' : 'bg-warn/20 text-warn')
const dotGlyph = (s: DiagStep['status']) => (s === 'ok' ? '✓' : s === 'fail' ? '✗' : '!')

async function connectWithCode(appKey: string, code: string) {
  const session = await exchangeSession(appKey.trim(), code.trim())
  return { fields: { appKey: session.appKey }, session }
}

export default function BreezePanel() {
  const login = useLogin('breeze')
  const [relay, setRelay] = useState<HelperInfo | null>(null)
  const feed = useLive(s => s.feed)
  const loading = useLive(s => s.marketStatus === 'loading')
  const [appKey, setAppKey] = useState(login.fields.appKey ?? '')
  const [code, setCode] = useState('')
  const [steps, setSteps] = useState<DiagStep[] | null>(null)
  const [running, setRunning] = useState(false)
  const auth = useAuth()
  const session = login.session as BreezeSession | null
  const helper = !relay ? 'unknown' : relay.available ? 'ok' : 'missing'
  const helperTone = helper === 'ok' ? 'bg-soft text-mute' : helper === 'missing' ? 'bg-hint text-down' : 'bg-soft text-mute'
  useEffect(() => { void helperInfo().then(setRelay) }, [auth.signedIn])

  async function diagnose() {
    setRunning(true)
    setSteps([])
    try { await runBreezeDiagnostics(session, setSteps) } finally { setRunning(false) }
  }

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <div className="space-y-3">
        <div className={`rounded-xl p-3 text-[13px] ${helperTone}`}>
          <span className="font-medium text-ink">Breeze relay: {helper === 'ok' ? 'running' : helper === 'missing' ? 'not available' : 'checking…'}</span>
          <p className="mt-1">
            {helper === 'missing'
              ? 'Breeze blocks browsers (no CORS, and its login call is a GET with a body), so it needs a small relay on the same server as this app: npm run dev locally, or the api/ folder deployed on Vercel. A plain static host cannot use Breeze.'
              : 'Calls to ICICI are passed through the relay on this app’s own server. It stores nothing and only forwards your own login, and requests for past prices, your holdings and your trades.'}
          </p>
        </div>
        {relay?.needsLogin && !auth.signedIn && (
          <div className="inset">
            <SignIn why="This relay only answers a signed-in browser." />
          </div>
        )}

        <div className={`rounded-xl p-3 text-sm ${session ? 'bg-soft' : 'bg-soft'}`}>
          <div className="flex items-center justify-between gap-2">
            <span className="font-medium">{session ? 'Connected' : 'Not connected'}</span>
            {session && <span className="tag !text-up">Session active</span>}
          </div>
          <p className="mt-1 text-[13px] text-mute">
            {session
              ? `Signed in as ${session.userId}. Sessions are daily; this one is assumed to last until ${dateTime(session.expiresAt)}.`
              : 'Log in with ICICI to load NSE prices. Without a session the app shows data saved on this device.'}
          </p>
        </div>
        {login.error && <p className="rounded-xl bg-hint p-2.5 text-[13px] text-down">{login.error}</p>}
        {feed.message && <p className="text-[13px] text-warn">{feed.message}</p>}

        <label className="block">
          <span className="label">App key</span>
          <input className="field mt-1" autoComplete="off" value={appKey} onChange={e => setAppKey(e.target.value)} />
        </label>
        <div className="flex flex-wrap gap-2">
          <button className="btn btn-primary" disabled={!appKey.trim() || helper === 'missing'} onClick={() => beginLogin(appKey.trim())}>
            {session ? 'Log in again' : 'Log in with ICICI'}
          </button>
          {session && <button className="btn" onClick={() => void disconnect('breeze')}>Disconnect</button>}
          <button className="btn" disabled={loading} onClick={() => void loadMarket()}>{loading ? 'Loading…' : 'Refresh data'}</button>
        </div>

        <div className="inset">
          <div className="label mb-1">Or paste the session code</div>
          <p className="mb-2 text-[13px] text-mute">
            If ICICI does not return you here after login, copy the <code className="text-ink">API_Session</code> value from the address bar of the page it lands on. Each code works once.
          </p>
          <div className="flex gap-2">
            <input className="field" placeholder="API_Session value" autoComplete="off" value={code} onChange={e => setCode(e.target.value)} />
            <button
              className="btn"
              disabled={!appKey.trim() || !code.trim() || helper === 'missing'}
              onClick={() => { void signInTo('breeze', () => connectWithCode(appKey, code)); setCode('') }}
            >
              Connect
            </button>
          </div>
        </div>
      </div>

      <div className="space-y-3 text-[13px] text-mute">
        <div className="inset">
          <div className="label mb-1">Redirect URL for your Breeze app</div>
          <code className="block break-all rounded-lg bg-soft p-2 text-[13px] text-ink">{breezeRedirectUri()}</code>
          <p className="mt-2">Set this exact address as the redirect URL in the Breeze API portal. ICICI sends you back with a POST, which only this address accepts, so do not use the site root. No secret key is needed for prices. Importing your holdings needs it, on the server only (BREEZE_SECRET_KEY in Vercel): never enter it here. This app only reads and never places orders.</p>
        </div>

        <div className="inset">
          <div className="flex items-center justify-between">
            <span className="label">Connection test</span>
            <button className="btn" disabled={running} onClick={() => void diagnose()}>{running ? 'Testing…' : 'Run test'}</button>
          </div>
          {steps === null && <p className="mt-2">Checks the helper, your session, a real history call, the symbol map and the live feed, one stage at a time.</p>}
          <ul className="mt-2 space-y-2">
            {steps?.map(st => (
              <li key={st.label} className="flex gap-2">
                <span className={`mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full text-[13px] ${dotClass(st.status)}`}>{dotGlyph(st.status)}</span>
                <div><div className="text-ink">{st.label}</div><div>{st.detail}</div></div>
              </li>
            ))}
          </ul>
        </div>

        {session && <TradesCheck session={session} />}

        <p>Limits: 100 calls a minute and 5,000 a day. Requests are paced below that. History comes from daily bars; live prices come over ICICI's streaming socket and only flow while the market is open.</p>
        <p className="text-warn">The live feed is the least certain part: the official client sends a User-Agent header that browsers cannot set. If the test reports it cannot connect, history still works and prices stay end-of-day.</p>
      </div>
    </div>
  )
}

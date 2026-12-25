import { useState } from 'react'
import { disconnect } from '../../stores/app'
import { useLogin } from '../../stores/connection'
import { loadMarket, useLive } from '../../stores/live'
import { beginLogin, redirectUri } from '../../providers/fyers/auth'
import type { FyersSession } from '../../providers/fyers/types'
import { dateTime } from '../format'

export default function FyersPanel() {
  const login = useLogin('fyers')
  const feed = useLive(s => s.feed)
  const loading = useLive(s => s.marketStatus === 'loading')
  const [appId, setAppId] = useState(login.fields.appId ?? '')
  const [secret, setSecret] = useState('')
  const [remember, setRemember] = useState(login.hasSecret)
  const [copied, setCopied] = useState(false)
  const redirect = redirectUri()
  const session = login.session as FyersSession | null
  const canConnect = appId.trim().length > 0 && (secret.trim().length > 0)

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <div className="space-y-3">
        <div className={`rounded-xl border p-3 text-sm ${session ? 'border-up/30 bg-up/5' : 'border-line'}`}>
          <div className="flex items-center justify-between gap-2">
            <span className="font-medium">{session ? 'Connected' : 'Not connected'}</span>
            {session && <span className="chip border-up/40 text-up">Session active</span>}
          </div>
          <p className="mt-1 text-xs text-mute">
            {session ? `Signed in as ${session.appId}. FYERS sessions end at 06:30 IST (${dateTime(session.expiresAt)}); reconnect each trading day.` : 'Log in with your FYERS app to load live NSE prices. Without a session the app shows data saved on this device.'}
          </p>
        </div>
        {login.error && <p className="rounded-lg border border-down/40 bg-down/5 p-2.5 text-xs text-down">{login.error}</p>}
        {feed.message && <p className="text-xs text-warn">{feed.message}</p>}

        <label className="block"><span className="label">App ID</span><input className="field mt-1" placeholder="XXXXXXXXXX-100" autoComplete="off" value={appId} onChange={e => setAppId(e.target.value)} /></label>
        <label className="block"><span className="label">App secret</span><input className="field mt-1" type="password" autoComplete="off" placeholder={login.hasSecret ? 'Saved on this device. Enter again to change' : ''} value={secret} onChange={e => setSecret(e.target.value)} /></label>
        <label className="flex items-start gap-2 text-xs text-mute">
          <input type="checkbox" className="mt-0.5 accent-[var(--color-accent)]" checked={remember} onChange={e => setRemember(e.target.checked)} />
          <span>Remember the secret on this device so reconnecting only needs a tap. It is stored unencrypted in this browser's local database and is never included in backups. Leave unchecked to type it each day.</span>
        </label>
        <div className="flex flex-wrap gap-2">
          <button className="btn btn-primary" disabled={!canConnect} onClick={() => beginLogin(appId.trim(), secret.trim(), remember)}>{session ? 'Reconnect' : 'Connect FYERS'}</button>
          {session && <button className="btn" onClick={() => void disconnect('fyers')}>Disconnect</button>}
          <button className="btn" disabled={loading} onClick={() => void loadMarket()}>{loading ? 'Loading…' : 'Refresh data'}</button>
        </div>
      </div>

      <div className="space-y-3 text-xs text-mute">
        <div className="rounded-xl border border-line p-3">
          <div className="label mb-1">Redirect URL for your FYERS app</div>
          <code className="block break-all rounded-lg bg-bg/60 p-2 text-[11px] text-ink">{redirect}</code>
          <button className="btn btn-sm mt-2" onClick={() => { void navigator.clipboard?.writeText(redirect); setCopied(true); setTimeout(() => setCopied(false), 1500) }}>{copied ? 'Copied' : 'Copy'}</button>
          <p className="mt-2">FYERS only redirects to the exact URL registered on the app, so register this one unchanged.</p>
        </div>
        <ol className="list-decimal space-y-1.5 pl-4">
          <li>In your FYERS API dashboard, create an <span className="text-ink">individual</span> app.</li>
          <li>Paste the redirect URL above.</li>
          <li>Grant <span className="text-ink">Market Data</span> permission only. This app never places orders, so give it no trading rights.</li>
          <li>Enter the App ID and secret here and connect.</li>
        </ol>
        <p>The secret is used once at login to prove your identity (as a hash). Prices come straight from FYERS to this device; there is no server in between.</p>
        <p>Free plan limits: 50 data calls a minute and 100 live symbols. Requests are paced below that, and the first load takes a minute or two.</p>
      </div>
    </div>
  )
}

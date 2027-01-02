import { useState } from 'react'
import { signIn, useAuth } from '../../market/auth'
import { signOutHere } from '../../stores/app'

/** The deployment's one password, and the 6-digit code when it asks for one. Shown wherever a feature needs the backend; signing in once unlocks all of them. */
export function SignIn({ why }: { why: string }) {
  const auth = useAuth()
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  if (!auth.known) return <p className="text-small text-quiet">Checking the server…</p>
  if (!auth.configured) return <p className="text-small text-quiet">{why} It needs a deployment with APP_PASSWORD set (a local run or a static host has no sign-in).</p>

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(await signIn(password, code))
    setBusy(false)
    setCode('')
    if (!auth.code) setPassword('')
  }

  return (
    <form className="space-y-2" onSubmit={e => void submit(e)}>
      <label className="block">
        <span className="label">Password</span>
        <input className="field mt-1" type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} />
      </label>
      {auth.code && (
        <label className="block">
          <span className="label">6-digit code from your authenticator app</span>
          <input className="field mt-1" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]*" maxLength={7} value={code} onChange={e => setCode(e.target.value)} />
        </label>
      )}
      <p className="text-small text-quiet">{why} Signing in sets a cookie that scripts cannot read; the password itself is not stored.</p>
      <button className="btn btn-primary" type="submit" disabled={busy || !password || (auth.code && !code)}>{busy ? 'Signing in…' : 'Sign in'}</button>
      {error && <p className="text-small font-semibold text-ink">{error}</p>}
    </form>
  )
}

export function SignOutButton() {
  const [error, setError] = useState<string | null>(null)
  return (
    <>
      <button className="btn" onClick={() => void signOutHere().then(setError)}>Sign out</button>
      {error && <p role="status" className="w-full text-small font-semibold text-ink">{error}</p>}
    </>
  )
}

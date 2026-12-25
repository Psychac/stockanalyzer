import { create } from 'zustand'
import type { DataSource } from '../domain/types'
import { clearSession, loadBreeze, loadCredentials, loadDataSource, saveBreeze, saveCredentials } from '../db/db'
import { FyersClient } from '../providers/fyers/client'
import { FyersProvider } from '../providers/fyers/provider'
import { beginLogin } from '../providers/fyers/auth'
import type { FyersSession } from '../providers/fyers/types'
import { BreezeClient } from '../providers/breeze/client'
import { BreezeProvider } from '../providers/breeze/provider'
import { beginLogin as beginBreezeLogin, defaultAppKey, helperInfo, type BreezeSession } from '../providers/breeze/session'
import type { MarketDataProvider } from '../providers/types'

/** Which data source is selected, and the broker logins behind it. (The app's own password sign-in is in market/auth.) */
interface ConnectionState {
  source: DataSource
  fyers: { appId: string; hasSecret: boolean; session: FyersSession | null; loginError: string | null }
  breeze: { appKey: string; session: BreezeSession | null; loginError: string | null; helper: 'unknown' | 'ok' | 'missing'; needsLogin: boolean }
}
export type BrokerSession = FyersSession | BreezeSession

export const useConnection = create<ConnectionState>(() => ({
  source: 'demo',
  fyers: { appId: '', hasSecret: false, session: null, loginError: null },
  breeze: { appKey: '', session: null, loginError: null, helper: 'unknown', needsLogin: false },
}))

type Fyers = ConnectionState['fyers']
type Breeze = ConnectionState['breeze']
export const patchFyers = (p: Partial<Fyers>) => useConnection.setState(s => ({ fyers: { ...s.fyers, ...p } }))
export const patchBreeze = (p: Partial<Breeze>) => useConnection.setState(s => ({ breeze: { ...s.breeze, ...p } }))

export const sessionValid = (s: { expiresAt: number } | null, now = Date.now()) => !!s && s.expiresAt > now

/** The selected source's session, or null when it needs none or has none that is still valid. */
export function activeSession(now = Date.now()): BrokerSession | null {
  const { source, fyers, breeze } = useConnection.getState()
  const s = source === 'fyers' ? fyers.session : source === 'breeze' ? breeze.session : null
  return sessionValid(s, now) ? s : null
}

/** A provider for the selected source, or null when there is no usable session. */
export function createProvider(): MarketDataProvider | null {
  const { source, fyers, breeze } = useConnection.getState()
  if (source === 'fyers' && sessionValid(fyers.session)) {
    const sess = fyers.session!
    return new FyersProvider(new FyersClient(() => ({ appId: sess.appId, accessToken: sess.accessToken })))
  }
  if (source === 'breeze' && sessionValid(breeze.session)) {
    const sess = breeze.session!
    return new BreezeProvider(new BreezeClient(() => sess), sess)
  }
  return null
}

/** Forget a session the broker rejected, unless it has already been replaced by a new login. */
export async function dropSession(rejected: BrokerSession | null) {
  const { fyers, breeze } = useConnection.getState()
  if (!rejected) return
  if (breeze.session === rejected) {
    patchBreeze({ session: null })
    await saveBreeze({ appKey: breeze.appKey })
  } else if (fyers.session === rejected) {
    patchFyers({ session: null })
    await clearSession()
  }
}

export async function loadConnection() {
  const [source, creds, bz] = await Promise.all([loadDataSource(), loadCredentials(), loadBreeze()])
  useConnection.setState({ source })
  patchFyers({ appId: creds?.appId ?? '', hasSecret: !!creds?.secret, session: creds?.session && sessionValid(creds.session) ? creds.session : null, loginError: null })
  patchBreeze({ appKey: bz?.appKey || defaultAppKey(), session: bz?.session && sessionValid(bz.session) ? bz.session : null, loginError: null })
}

export const connectFyers = (appId: string, secret: string, remember: boolean) => beginLogin(appId.trim(), secret.trim(), remember)
export const connectBreeze = (appKey: string) => beginBreezeLogin(appKey.trim())

/** Forget a login on request. FYERS also forgets a remembered secret. */
export async function forgetFyers() {
  const creds = await loadCredentials()
  if (creds) await saveCredentials({ appId: creds.appId })
  useConnection.setState({ fyers: { appId: creds?.appId ?? '', hasSecret: false, session: null, loginError: null } })
}
export async function forgetBreeze() {
  await saveBreeze({ appKey: useConnection.getState().breeze.appKey })
  patchBreeze({ session: null, loginError: null })
}

export async function checkBreezeHelper() {
  const info = await helperInfo()
  patchBreeze({ helper: info.available ? 'ok' : 'missing', needsLogin: info.needsLogin })
}

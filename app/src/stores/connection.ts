import { create } from 'zustand'
import type { DataSource } from '../domain/types'
import { clearSession, loadDataSource, loadLogin, saveLogin } from '../db/db'
import type { Login, ProviderEntry, Session } from '../providers/entry'
import { PROVIDERS } from '../providers/registry'
import type { MarketDataProvider } from '../providers/types'

/** Which data source is selected, and the broker logins behind it. (The app's own password sign-in is in market/auth.) */
interface ConnectionState {
  source: DataSource
  /** By provider id. */
  logins: Record<string, LoginState>
}
export interface LoginState {
  /** What the login form remembers, e.g. an app id. A stored secret is only ever reported by `hasSecret`. */
  fields: Record<string, string>
  hasSecret: boolean
  session: Session | null
  error: string | null
}
const NO_LOGIN: LoginState = { fields: {}, hasSecret: false, session: null, error: null }

export const useConnection = create<ConnectionState>(() => ({ source: 'demo', logins: {} }))
const get = useConnection.getState

export const loginOf = (provider: string) => get().logins[provider] ?? NO_LOGIN
export const useLogin = (provider: string) => useConnection(s => s.logins[provider] ?? NO_LOGIN)
export const patchLogin = (provider: string, p: Partial<LoginState>) =>
  useConnection.setState(s => ({ logins: { ...s.logins, [provider]: { ...(s.logins[provider] ?? NO_LOGIN), ...p } } }))

const sessionValid = (s: Session | null, now = Date.now()) => !!s && s.expiresAt > now
/** The parts of a login that may be shown: everything but the secret itself. */
const visible = ({ secret, ...fields }: Login['fields']) => ({
  fields: Object.fromEntries(Object.entries(fields).filter((e): e is [string, string] => !!e[1])), hasSecret: !!secret,
})

/** The selected provider, or undefined when prices come from the shared end-of-day data. */
export const currentEntry = (): ProviderEntry | undefined => PROVIDERS.get(get().source)
export const useCurrentEntry = () => useConnection(s => PROVIDERS.get(s.source))

/** The selected source's session, or null when it needs none or has none that is still valid. */
export function activeSession(now = Date.now()): Session | null {
  const s = loginOf(get().source).session
  return sessionValid(s, now) ? s : null
}
/** Whether the selected provider can be asked for prices: it needs no login, or has a valid session. */
export function canConnect(now = Date.now()): boolean {
  const entry = currentEntry()
  return !!entry && (!entry.login || !!activeSession(now))
}

export const createProvider = (): MarketDataProvider | null => (canConnect() ? currentEntry()!.create(activeSession()) : null)

/** Forget a session the broker rejected, unless it has already been replaced by a new login. */
export async function dropSession(rejected: Session | null) {
  const provider = rejected && Object.keys(get().logins).find(id => get().logins[id].session === rejected)
  if (!provider) return
  patchLogin(provider, { session: null })
  await clearSession(provider)
}

export async function loadConnection() {
  const [source, ...logins] = await Promise.all([
    loadDataSource(),
    ...PROVIDERS.list.filter(p => p.login).map(async (p): Promise<[string, LoginState]> => {
      const saved = await loadLogin(p.id)
      const { fields, hasSecret } = visible(saved?.fields ?? {})
      return [p.id, { fields: { ...p.login!.defaults?.(), ...fields }, hasSecret, session: saved && sessionValid(saved.session) ? saved.session : null, error: null }]
    }),
  ])
  // A provider that is no longer part of the app falls back to the shared data.
  useConnection.setState({ source: PROVIDERS.get(source) ? source : 'market', logins: Object.fromEntries(logins) })
}

export async function acceptLogin(provider: string, login: Login) {
  await saveLogin(provider, login)
  patchLogin(provider, { ...visible(login.fields), session: login.session, error: null })
}

/** Forget a login on request, with any remembered secret. The other fields stay, for next time. */
export async function forgetLogin(provider: string) {
  await saveLogin(provider, { fields: loginOf(provider).fields })
  patchLogin(provider, { hasSecret: false, session: null, error: null })
}

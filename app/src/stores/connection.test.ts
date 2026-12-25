import { beforeEach, describe, expect, it, vi } from 'vitest'

const NOW = Date.now()
const h = vi.hoisted(() => ({ rows: {} as Record<string, { fields: Record<string, string | undefined>; session: { expiresAt: number } | null }>, source: 'market' }))
vi.mock('../db/db', () => ({
  loadDataSource: async () => h.source,
  loadLogin: async (id: string) => h.rows[id] ?? null,
  saveLogin: async (id: string, l: { fields: Record<string, string>; session?: { expiresAt: number } }) => { h.rows[id] = { fields: l.fields, session: l.session ?? null } },
  clearSession: async (id: string) => { h.rows[id].session = null },
}))

import { acceptLogin, activeSession, canConnect, createProvider, dropSession, forgetLogin, loadConnection, loginOf, useConnection } from './connection'

const session = (ms: number) => ({ expiresAt: NOW + ms })
beforeEach(() => { h.rows = {}; h.source = 'market' })

describe('broker logins', () => {
  it('restores a saved login, reporting a secret without exposing it', async () => {
    h.source = 'fyers'
    h.rows.fyers = { fields: { appId: 'A-100', secret: 'hush' }, session: session(1000_000) }
    await loadConnection()
    expect(loginOf('fyers')).toEqual({ fields: { appId: 'A-100' }, hasSecret: true, session: h.rows.fyers.session, error: null })
    expect(JSON.stringify(useConnection.getState())).not.toContain('hush')
    expect(canConnect()).toBe(true)
    expect(createProvider()?.id).toBe('fyers')
  })

  it('does not use an expired session', async () => {
    h.source = 'fyers'
    h.rows.fyers = { fields: { appId: 'A' }, session: session(-1) }
    await loadConnection()
    expect(activeSession()).toBeNull()
    expect(createProvider()).toBeNull()
  })

  it('stores a secret the user chose to keep, and never puts it in the app state', async () => {
    await acceptLogin('fyers', { fields: { appId: 'A', secret: 'hush' }, session: session(1000) })
    expect(h.rows.fyers.fields.secret).toBe('hush')
    expect(loginOf('fyers')).toMatchObject({ fields: { appId: 'A' }, hasSecret: true, error: null })
    expect(JSON.stringify(useConnection.getState())).not.toContain('hush')
    await acceptLogin('fyers', { fields: { appId: 'A', secret: undefined }, session: session(1000) })
    expect(loginOf('fyers').hasSecret).toBe(false)
  })

  it('forgets the secret and session on request, and keeps the app id', async () => {
    await acceptLogin('fyers', { fields: { appId: 'A', secret: 'hush' }, session: session(1000) })
    await forgetLogin('fyers')
    expect(h.rows.fyers).toEqual({ fields: { appId: 'A' }, session: null })
    expect(loginOf('fyers')).toEqual({ fields: { appId: 'A' }, hasSecret: false, session: null, error: null })
  })

  it('a rejected session is dropped from the broker it belongs to, and the secret stays for reconnecting', async () => {
    const mine = session(1000)
    const other = session(1000)
    await acceptLogin('fyers', { fields: { appId: 'A', secret: 'hush' }, session: mine })
    await acceptLogin('breeze', { fields: { appKey: 'K' }, session: other })
    await dropSession(mine)
    expect(loginOf('fyers')).toMatchObject({ hasSecret: true, session: null })
    expect(h.rows.fyers.fields.secret).toBe('hush')
    expect(loginOf('breeze').session).toBe(other)
  })

  it('falls back to the shared data when the saved source is no longer part of the app', async () => {
    h.source = 'gone'
    await loadConnection()
    expect(useConnection.getState().source).toBe('market')
  })
})

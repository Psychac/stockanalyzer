import { loadSettings, saveDataSource } from '../db/db'
import type { DataSource } from '../domain/types'
import type { Login } from '../providers/entry'
import { PROVIDERS } from '../providers/registry'
import { acceptLogin, forgetLogin, loadConnection, loginOf, patchLogin, useConnection } from './connection'
import { attachLive, detachLive, loadMarket, resetLive, useLive, waitForIndices } from './live'
import { clearMarketData, loadCachedMarket, loadIndices, loadSearchIndex, refreshMarketMeta } from './market'
import { followHash, go } from './nav'
import { errText } from './problems'
import { loadScanners } from './scanners'
import { useSettings } from './settings'
import { useStocks } from './stocks'
import { addItem, loadWatchlist, removeItem, watchedExchanges } from './watchlist'

/** Actions that span several stores. Each store on its own knows nothing of these. */

let started = false
export async function init() {
  if (started) return // React runs effects twice in development
  started = true
  followHash()
  await reloadUserData()
  const indices = loadIndices()
  waitForIndices(indices)
  void refreshMarketMeta()
  void loadSearchIndex()
  // Watchlist stocks from the market-wide data need that data to show prices; read it from this device, no download.
  const exs = watchedExchanges()
  if (exs.length) void loadCachedMarket(exs)
  for (const { id, login } of PROVIDERS.list) {
    if (!login) continue
    try {
      const done = await login.complete(loginOf(id).fields)
      if (!done) continue
      await acceptLogin(id, done)
    } catch (e) { patchLogin(id, { error: errText(e) }) }
    await selectAfterLogin(id)
  }
  await loadMarket()
}

/** Back from a broker's login page: show Settings with the result. `init` loads the data afterwards. */
async function selectAfterLogin(source: DataSource) {
  useConnection.setState({ source })
  await saveDataSource(source)
  go('settings')
}

export async function reloadUserData() {
  const [settings] = await Promise.all([loadSettings(), loadWatchlist(), loadScanners(), loadConnection()])
  useSettings.setState(settings, true)
}

/** Select a data source. The old one's prices leave the screen in the same step, before anything is awaited. */
export async function setSource(source: DataSource) {
  useConnection.setState({ source })
  resetLive()
  useStocks.setState({ extraStatus: null })
  await Promise.all([saveDataSource(source), loadMarket()])
}

export async function disconnect(provider: string) {
  await forgetLogin(provider)
  await loadMarket()
}

/** Log in from inside the app, for when a provider's redirect cannot return here: `work` is its own login call. */
export async function signInTo(provider: string, work: () => Promise<Login>) {
  try { await acceptLogin(provider, await work()) } catch (e) {
    patchLogin(provider, { error: errText(e) })
    return
  }
  if (useConnection.getState().source === provider) await loadMarket()
  else await setSource(provider)
}

export async function star(instrumentId: string, from: string) {
  if (await addItem(instrumentId, from)) void attachLive(instrumentId)
}
export async function unstar(instrumentId: string) {
  await removeItem(instrumentId)
  detachLive(instrumentId)
}

export async function removeMarketData() {
  await clearMarketData()
  // Stocks opened from the market data are gone with it; live ones stay.
  useLive.setState(s => ({ extras: new Map([...s.extras].filter(([, v]) => v.source !== 'market')) }))
}

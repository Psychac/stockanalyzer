import { loadSettings, saveBreeze, saveCredentials, saveDataSource } from '../db/db'
import type { DataSource } from '../domain/types'
import { completeLoginFromUrl as completeBreezeLogin, exchangeSession } from '../providers/breeze/session'
import { completeLoginFromUrl } from '../providers/fyers/auth'
import { forgetBreeze, forgetFyers, loadConnection, patchBreeze, patchFyers, useConnection } from './connection'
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
  try {
    const done = await completeLoginFromUrl()
    if (done) {
      await saveCredentials({ ...done.credentials, session: done.session })
      patchFyers({ appId: done.credentials.appId, hasSecret: !!done.credentials.secret, session: done.session, loginError: null })
      await selectAfterLogin('fyers')
    }
  } catch (e) {
    patchFyers({ loginError: errText(e) })
    await selectAfterLogin('fyers')
  }
  try {
    const bz = await completeBreezeLogin(useConnection.getState().breeze.appKey)
    if (bz) {
      await saveBreeze({ appKey: bz.appKey, session: bz })
      patchBreeze({ appKey: bz.appKey, session: bz, loginError: null })
      await selectAfterLogin('breeze')
    }
  } catch (e) {
    patchBreeze({ loginError: errText(e) })
    await selectAfterLogin('breeze')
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

export async function disconnectFyers() {
  await forgetFyers()
  await loadMarket()
}
export async function disconnectBreeze() {
  await forgetBreeze()
  await loadMarket()
}

/** Fallback when the redirect cannot return to this app: paste the API_Session code from the address bar. */
export async function connectBreezeWithCode(appKey: string, apiSession: string) {
  try {
    const session = await exchangeSession(appKey.trim(), apiSession.trim())
    await saveBreeze({ appKey: session.appKey, session })
    patchBreeze({ appKey: session.appKey, session, loginError: null })
  } catch (e) {
    patchBreeze({ loginError: errText(e) })
    return
  }
  if (useConnection.getState().source === 'breeze') await loadMarket()
  else await setSource('breeze')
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
  // Stocks opened from the market data are gone with it; live and Breeze-fetched ones stay.
  useLive.setState(s => ({ extras: new Map([...s.extras].filter(([, v]) => v.source !== 'market')) }))
}

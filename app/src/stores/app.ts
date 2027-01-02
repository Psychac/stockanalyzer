import { record, saveDataSource, type ShortlistItem } from '../db/db'
import { parseBackup } from '../db/backup'
import type { DataSource } from '../domain/types'
import type { Login } from '../providers/entry'
import { PROVIDERS } from '../providers/registry'
import { acceptLogin, currentEntry, forgetLogin, loadConnection, loginOf, patchLogin, useConnection } from './connection'
import { attachLive, detachLive, loadMarket, reconnectLive, resetLive, tendLive, useLive, waitForIndices } from './live'
import { clearMarketData, loadCachedMarket, loadIndices, loadMarketData, loadSearchIndex, refreshMarketMeta } from './market'
import { followHash, go, useNav, stockOf } from './nav'
import { errText } from './problems'
import { loadConfig, setSettings, useConfig } from './config'
import { signOut } from '../market/auth'
import { followedExchanges, forgetHoldings, loadHoldings } from './holdings'
import { loadJournal } from './journal'
import { loadLayouts } from './layouts'
import { loadScanners, loadUserScanners } from './scanners'
import { dropSync, startSync } from './sync'
import { openAddress, useStocks } from './stocks'
import { addItem, loadWatchlist, removeItem, restoreItem, useWatchlist } from './watchlist'

/** Actions that span several stores. Each store on its own knows nothing of these. */

let started = false
export async function init() {
  if (started) return // React runs effects twice in development
  started = true
  followHash()
  document.addEventListener('visibilitychange', tendLive)
  window.addEventListener('online', reconnectLive)
  const asked = askedStock()
  if (asked) useStocks.setState({ chartSymbol: asked, extraStatus: { id: asked, state: 'loading' } })
  await reloadUserData()
  const indices = loadIndices()
  waitForIndices(indices)
  void refreshMarketMeta()
  void loadSearchIndex()
  // Watchlist stocks from the market-wide data need that data to show prices; read it from this device, no download. So does a
  // stock the app opens on, which should not wait for the network either.
  const watched = followedExchanges()
  const own = asked && !currentEntry()?.synthetic && !useConfig.getState().values.market.indices.some(i => i.id === asked) ? (['NSE', 'BSE'] as const).find(ex => asked.startsWith(`${ex}:`)) : undefined
  const alsoOpen = own && !watched.includes(own) ? own : undefined
  if (alsoOpen || watched.length) void loadCachedMarket(alsoOpen ? [alsoOpen, ...watched] : watched)
  for (const { id, login } of PROVIDERS.list) {
    if (!login) continue
    try {
      const done = await login.complete(loginOf(id).fields)
      if (!done) continue
      await acceptLogin(id, done)
    } catch (e) { patchLogin(id, { error: errText(e) }) }
    await selectAfterLogin(id)
  }
  void startSync(showShared)
  const market = loadMarket()
  // Demo stocks exist only once they are made. Real ones can open as soon as the index list tells a stock from an index.
  await (currentEntry()?.synthetic ? market : indices)
  // The watched exchanges are brought up to date by loadMarket.
  if (alsoOpen) void loadMarketData([alsoOpen])
  const openAsked = () => { const id = askedStock(); if (id) openAddress(id) }
  openAsked()
  useNav.subscribe(openAsked)
  await market
}
const askedStock = () => { const { route, sub } = useNav.getState(); return route === 'stock' && sub ? stockOf(sub).id : null }

/** Back from a broker's login page: show the price source with the result. `init` loads the data afterwards. */
async function selectAfterLogin(source: DataSource) {
  useConnection.setState({ source })
  await saveDataSource(source)
  go('settings', 'source')
}

async function reloadUserData() {
  await Promise.all([loadConfig(), loadWatchlist(), loadScanners(), loadLayouts(), loadHoldings(), loadJournal(), loadConnection()])
}

/** Show what a sync brought: stocks added on another device get prices here, removed ones go. */
async function showShared() {
  const before = useWatchlist.getState().shortlist.map(s => s.instrumentId)
  const had = followedExchanges()
  await Promise.all([loadWatchlist(), loadUserScanners(), loadLayouts(), loadHoldings(), loadJournal()])
  const after = useWatchlist.getState().shortlist.map(s => s.instrumentId)
  const added = after.filter(id => !before.includes(id))
  for (const id of before) if (!after.includes(id)) detachLive(id)
  for (const id of added) void attachLive(id)
  if ((added.length || followedExchanges().some(ex => !had.includes(ex))) && useConnection.getState().source === 'market') void loadMarketData(followedExchanges())
}

/** Import a backup file. Anything wrong with it, or with saving the settings, and nothing is changed. */
export async function importBackup(raw: unknown) {
  const { scanners, shortlist, layouts, settings } = parseBackup(raw)
  if (settings) {
    const problem = await setSettings({ ...useConfig.getState().values.sizing, ...settings })
    if (problem) throw new Error(`the settings could not be saved. ${problem}`)
  }
  await record(...scanners.map(value => ({ table: 'scanners' as const, op: 'put' as const, value })), ...shortlist.map(value => ({ table: 'watchlist' as const, op: 'put' as const, value })), ...layouts.map(value => ({ table: 'layouts' as const, op: 'put' as const, value })))
  await Promise.all([loadWatchlist(), loadUserScanners(), loadLayouts()])
  return { scanners: scanners.length, shortlist: shortlist.length, layouts: layouts.length }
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

export async function restar(item: ShortlistItem) {
  await restoreItem(item)
  void attachLive(item.instrumentId)
}

/** Holdings and trades leave this device with the sign-in. Gives what went wrong, or null; then nothing was removed, as the next sync would bring it back. */
export async function signOutHere(): Promise<string | null> {
  const problem = await signOut()
  if (problem) return problem
  dropSync()
  await forgetHoldings()
  return null
}

export async function removeMarketData() {
  await clearMarketData()
  // Stocks opened from the market data are gone with it; live ones stay.
  useLive.setState(s => ({ extras: new Map([...s.extras].filter(([, v]) => v.source !== 'market')) }))
}

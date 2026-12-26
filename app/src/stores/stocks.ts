import { create } from 'zustand'
import type { Exchange } from '../../api/_lib/data/history'
import type { CandleSet } from '../domain/types'
import { lastSessionClose } from '../domain/time'
import { cacheFor } from '../db/db'
import { finalizeCandles } from '../providers/candles'
import { ProviderError } from '../providers/errors'
import { activeSession, canConnect, currentEntry } from './connection'
import { LIVE_BARS, addExtra, currentProvider, currentToken, indexCandles, indexName, isCurrent, onAuthLost, useLive } from './live'
import { historyOf, loadMarketData, marketSet, useMarket } from './market'
import { go } from './nav'
import { errText } from './problems'

/** The stock or index being looked at, and the ways to open one. */
interface StocksState {
  chartSymbol: string | null
  extraStatus: { id: string; state: 'loading' | 'error'; message?: string } | null
}
export const useStocks = create<StocksState>(() => ({ chartSymbol: null, extraStatus: null }))

type ExtraStatus = StocksState['extraStatus']
const setStatus = (extraStatus: ExtraStatus) => useStocks.setState({ extraStatus })
/** Finish loading `id`, unless the user has moved on to another stock whose own status must stay. */
const settle = (id: string, status: ExtraStatus) => { if (useStocks.getState().extraStatus?.id === id) setStatus(status) }

const known = (id: string) => useLive.getState().sets.get(id) ?? useLive.getState().extras.get(id)

/** Candles for any stock the app can show: live or demo, opened from search, or in the market-wide data. */
export const setFor = (id: string): CandleSet | undefined => known(id) ?? marketSet(id)

export function openChart(id: string) {
  if (!known(id)) {
    const cs = marketSet(id)
    if (cs) addExtra(id, cs)
  }
  useStocks.setState({ chartSymbol: id })
  go('stock', id)
}

/** Chart of a market index (Nifty 50, Sensex, ...). End-of-day. */
export function openIndex(id: string) {
  const candles = indexCandles(id)
  const name = indexName(id)
  if (!candles || candles.length < 2 || !name) return
  addExtra(id, {
    instrument: { id, exchange: id.startsWith('BSE:') ? 'BSE' : 'NSE', symbol: name, name: `${name} index`, sector: 'Index', kind: 'index' },
    timeframe: '1D', candles, source: 'market', asOf: candles[candles.length - 1].t,
  })
  useStocks.setState({ chartSymbol: id })
  go('stock', id)
}

/** Open any market stock. If its exchange's data is not on this device yet, download it first (about 6 MB, once). */
export async function openMarketStock(id: string) {
  const ex = id.slice(0, 3) as Exchange
  if (known(id) || historyOf(ex)) return openChart(id)
  useStocks.setState({ chartSymbol: id, extraStatus: { id, state: 'loading' } })
  go('stock', id)
  if (!(await loadMarketData([ex]))) return settle(id, { id, state: 'error', message: useMarket.getState().market.message ?? 'Market data is not available.' })
  const cs = marketSet(id)
  if (!cs) return settle(id, { id, state: 'error', message: `${id.replace(/^\w+:/, '')} has no recent end-of-day data.` })
  if (!known(id)) addExtra(id, cs)
  settle(id, null)
}

/** Open whatever an address names: a bookmark, a reload, or Back. */
export function openAddress(id: string) {
  if (useStocks.getState().chartSymbol === id && known(id)) return
  if (indexCandles(id)) return openIndex(id)
  const listed = useMarket.getState().searchIndex?.some(i => i[0] === id)
  if (!known(id) && listed === false && currentEntry()?.instruments && canConnect()) return void openFromProvider(id)
  void openMarketStock(id)
}

/** Open a stock from the live provider's own list, fetching just that stock from it. */
export async function openFromProvider(id: string) {
  if (known(id)) return openChart(id)
  const t = currentToken()
  const provider = currentProvider()
  const session = activeSession()
  const entry = currentEntry()
  useStocks.setState({ chartSymbol: id, extraStatus: { id, state: 'loading' } })
  go('stock', id)
  if (!entry?.instruments || !provider || !canConnect()) {
    return settle(id, { id, state: 'error', message: 'This stock can only be fetched while its live source is connected. Connect it under More, Price source, or pick a stock marked End-of-day in search.' })
  }
  try {
    const [inst] = await entry.instruments([id.slice(4)])
    if (!inst) throw new ProviderError(`${entry.short} does not know ${id.slice(4)}.`, 'api')
    const cache = cacheFor(entry.id)
    const now = Date.now()
    const cached = await cache.get(inst.id)
    let candles = cached && cached.fetchedAt >= lastSessionClose(now) ? cached.candles : undefined
    if (!candles) {
      candles = (await provider.getHistoricalCandles(inst, '1D', LIVE_BARS)).candles
      if (candles.length) await cache.put(inst.id, candles, now)
    }
    if (!isCurrent(t)) return settle(id, { id, state: 'error', message: 'The data source changed while this stock was loading. Open it again.' })
    if (candles.length < 2) throw new ProviderError(`${entry.short} returned no daily history for ${inst.symbol}.`, 'api')
    addExtra(id, { instrument: inst, timeframe: '1D', candles: finalizeCandles(candles, now), source: entry.id, asOf: candles[candles.length - 1].t })
    settle(id, null)
    provider.watch?.(inst)
  } catch (e) {
    if (e instanceof ProviderError && e.kind === 'auth') await onAuthLost(t, session, e.message)
    settle(id, { id, state: 'error', message: errText(e) })
  }
}

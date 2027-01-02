import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { create } from 'zustand'
import type { ShortlistItem, ShortlistStatus } from '../db/db'
import { UNCLASSIFIED, type CandleSet } from '../domain/types'
import { isMarketOpen, marketPhase, type Phase } from '../domain/time'
import { STRATEGIES, type Strategy, type TradePlan } from '../domain/trade'
import { makeContext } from '../domain/scanner'
import { istDate } from '../domain/time'
import { marketRegime, type Regime } from '../domain/regime'
import { worstOpening } from '../domain/buying'
import type { Bet } from '../domain/bets'
import { bookOf, resultOf, tradeAlert, type Book } from '../domain/journal'
import { holdingDue, tradeDue, type Due } from '../domain/ownSplits'
import type { Position } from '../domain/holdings'
import type { Trade } from '../../api/_lib/private/records'
import { metalPlans, type MetalPlan } from '../domain/metals'
import { accountsKept, poolOf, swingMoney, swingParts, type Held, type Kept, type SwingMoney } from '../domain/portfolio'
import { longTrend, type NotJudged, type Trend, type WeakRules } from '../domain/weak'
import { followsOf, tradedADay, type Fund } from '../domain/funds'
import { isFund, isListedFund } from '../domain/isFund'
import { applyRules, type RuleInput, type Ruled } from '../domain/rules'
import { circuitLock } from '../domain/circuit'
import { bestPlan, entryOpen, holdOff, stockNote, watchRank } from '../domain/words'
import { useConfig } from '../stores/config'
import { followedExchanges, useHoldings } from '../stores/holdings'
import { useJournal } from '../stores/journal'
import { indexName, useLive } from '../stores/live'
import { historyOf, isFundAt, listingFor, loadMarketData, marketSet, useMarket, watchFor } from '../stores/market'
import { PROVIDERS, isSynthetic } from '../providers/registry'
import { setFor } from '../stores/stocks'
import { isIndex, useWatchlist } from '../stores/watchlist'
import { useConnection } from '../stores/connection'
import { indexStats } from '../indices'
import { dayLong, timeOnly } from './format'

const wide = matchMedia('(min-width: 64rem)')
const onWide = (f: () => void) => { wide.addEventListener('change', f); return () => wide.removeEventListener('change', f) }
/** Room for the list and the stock side by side. */
export const useWide = () => useSyncExternalStore(onWide, () => wide.matches)

const onSize = (f: () => void) => { addEventListener('resize', f); return () => removeEventListener('resize', f) }
/** The height of the screen in pixels. Lying on its side, a phone has little. */
export const useHeight = () => useSyncExternalStore(onSize, () => innerHeight)

/** What the market is doing, kept up to date. */
export function usePhase(): Phase {
  const [phase, setPhase] = useState(() => marketPhase(Date.now()))
  useEffect(() => {
    const t = setInterval(() => setPhase(marketPhase(Date.now())), 1_000)
    return () => clearInterval(t)
  }, [])
  return phase
}

/** When live prices last arrived, while they are really live. Null when stale, paused or after the close. */
export function useLiveSince(): number | null {
  usePhase()
  const feed = useLive(s => s.feed)
  return feed.mode === 'live' && isMarketOpen(Date.now()) ? feed.updatedAt : null
}

/** What it is called in your own holdings and trades, else `listed`: the exchanges shorten and shout. */
export function useOwnName(id: string, listed: string): string {
  const held = useHoldings(s => s.positions.find(p => p.instrumentId === id)?.name)
  const traded = useJournal(s => s.trades.find(t => t.instrumentId === id)?.name)
  return held ?? traded ?? listed
}
/** The latest price of a stock or fund, its change, and always the time it is from. `late`: it should be newer. */
export function useQuote(set: CandleSet): { last: number; changePct: number | null; when: string; late: boolean } {
  const since = useLiveSince()
  const feed = useLive(s => s.feed)
  const c = set.candles, last = c[c.length - 1], before = c[c.length - 2]
  const late = !last.closed && !since && feed.mode === 'stale' && !!feed.updatedAt
  return {
    last: last.c, changePct: before ? (last.c / before.c - 1) * 100 : null, late,
    when: `${!last.closed && since ? `Live, ${timeOnly(since)}` : late ? `Stale, last price at ${timeOnly(feed.updatedAt!)}` : `${last.closed ? 'Close' : 'Last price'} of ${dayLong(last.t)}`}${isSynthetic(set.source) ? ', demo' : ''}`,
  }
}

/** Real prices only: a demo price never values what you really own. */
export function heldSet(id: string): CandleSet | undefined {
  const set = setFor(id)
  return set && !isSynthetic(set.source) ? set : marketSet(id)
}

/** Load the end-of-day prices of every exchange you follow, hold or trade on, where they are not here yet. */
export function usePrices() {
  const counts = useMarket(s => s.market.counts)
  const wanted = followedExchanges().filter(ex => counts[ex] === undefined).join()
  useEffect(() => { if (wanted) void loadMarketData(wanted.split(',') as ('NSE' | 'BSE')[]) }, [wanted])
}

export const NO_SECTOR = 'Sector not known'
/** The industry of a stock, or null. Brokers name them in their own way, or not at all, so the market data's come first. */
export function sectorOf(id: string, set = heldSet(id)): string | null {
  const sector = marketSet(id)?.instrument.sector ?? set?.instrument.sector
  return sector && sector !== UNCLASSIFIED && sector !== 'Other' ? sector : null
}
/** What you hold with its latest prices, and how many of those are live. */
export function useHeld(): { held: Held[]; live: number } {
  const { positions, pools } = useHoldings()
  // What heldSet reads.
  const sets = useLive(s => s.sets)
  const extras = useLive(s => s.extras)
  const counts = useMarket(s => s.market.counts)
  return useMemo(() => {
    let live = 0
    const held = positions.filter(p => p.quantity > 0 || p.short > 0).map((position): Held => {
      const set = heldSet(position.instrumentId)
      const c = set?.candles.at(-1)
      // The market data has finished days only, so an unfinished one is from a live source.
      if (c && !c.closed && position.quantity > 0) live++
      return { position, pool: poolOf(pools, position.account, position.instrumentId), sector: sectorOf(position.instrumentId, set) ?? NO_SECTOR, last: c ? { price: c.c, prev: set!.candles.at(-2)?.c ?? null, date: istDate(c.t) } : null }
    })
    return { held, live }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [positions, pools, sets, extras, counts])
}

export function useWeakRules(): WeakRules {
  const portfolio = useConfig(s => s.values.portfolio), splitPct = useConfig(s => s.values.bets.splitPct)
  return useMemo(() => ({ ...portfolio, splitPct }), [portfolio, splitPct])
}
export interface Trending { id: string; name: string; trend: Trend | NotJudged }
/** How the price of each company you hold for the long term has done. Funds are left out: an index or a metal has no business to check. */
export function useTrends(): Trending[] {
  const { held } = useHeld()
  const rules = useWeakRules()
  return useMemo(() => {
    const own = held.filter(h => h.pool === 'long' && h.position.quantity > 0 && !isFund({ name: h.position.name, isin: h.position.entries.find(e => e.isin)?.isin }))
    return [...new Map(own.map(h => [h.position.instrumentId, h.position.name]))].flatMap(([id, name]) => {
      // The market data has the longest history, and follows splits. A broker's prices may not.
      const market = marketSet(id)
      const candles = (market ?? heldSet(id))?.candles
      return candles?.length ? [{ id, name, trend: longTrend(candles, rules, !!market) }] : []
    })
  }, [held, rules])
}

/** A split or bonus this holding, or open trade, does not follow yet. The published prices know of them; those of a broker do not. */
export const splitOf = (p: Position): Due | null => holdingDue(p, marketSet(p.instrumentId)?.events, useConfig.getState().values.bets.splitPct)
export const tradeSplitOf = (t: Trade): Due | null => tradeDue(t, marketSet(t.instrumentId)?.events, useConfig.getState().values.bets.splitPct)
const imports = (source: string) => PROVIDERS.list.some(p => p.holdings && p.id === source)
/** When each of your accounts was last brought up to date. */
export function useKept(): Kept[] {
  const { positions, checks } = useHoldings()
  const today = istDate(Date.now())
  return useMemo(() => accountsKept(positions, checks, today, imports), [positions, checks, today])
}
export interface TradeAlert { t: Trade; kind: 'stop' | 'target'; last: number; at: number }
/** Open trades whose latest price calls for something: stops before targets, real money before paper. Real prices only. */
export function useTradeAlerts(): TradeAlert[] {
  const trades = useJournal(s => s.trades)
  // What heldSet and tradeSplitOf read.
  const sets = useLive(s => s.sets)
  const extras = useLive(s => s.extras)
  const counts = useMarket(s => s.market.counts)
  return useMemo(() => {
    const found = trades.flatMap((t): TradeAlert[] => {
      const last = resultOf(t).left > 0 ? heldSet(t.instrumentId)?.candles.at(-1) : undefined
      // Until it follows a split, its stop is one for the old shares.
      const kind = last && !tradeSplitOf(t) ? tradeAlert(t, last.c, istDate(last.t)) : null
      return last && kind ? [{ t, kind, last: last.c, at: last.t }] : []
    })
    const rank = (a: TradeAlert) => (a.kind === 'stop' ? 0 : 2) + (a.t.account === 'real' ? 0 : 1)
    return found.sort((a, b) => rank(a) - rank(b))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trades, sets, extras, counts])
}
/** The holdings and open trades that wait for an answer about one. */
export function useSplitsDue(): { id: string; name: string; due: Due }[] {
  const positions = useHoldings(s => s.positions)
  const trades = useJournal(s => s.trades)
  const counts = useMarket(s => s.market.counts) // what marketSet changes with
  return useMemo(() => {
    const found = [...positions.map(p => ({ id: p.instrumentId, name: p.name, due: splitOf(p) })), ...trades.map(t => ({ id: t.instrumentId, name: t.name, due: tradeSplitOf(t) }))]
    return [...new Map(found.flatMap(f => (f.due ? [[f.id, { ...f, due: f.due }] as const] : []))).values()]
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [positions, trades, counts])
}

/** Every fund with prices on this device. `load`: get the prices when they are not here. */
export function useFunds(load = false): { funds: Fund[]; asOf: number | null } {
  const cfg = useConfig(s => s.values.funds)
  const n = useMarket(s => s.market.counts.NSE)
  const counts = useMarket(s => s.market.counts)
  useEffect(() => { if (load && n === undefined) void loadMarketData(['NSE']) }, [load, n])
  return useMemo(() => {
    const funds: Fund[] = []
    let asOf: number | null = null
    for (const s of Object.values(historyOf('NSE')?.stocks ?? {})) {
      const set = !s.inactive && isListedFund(s) ? marketSet(s.id) : undefined
      const stats = set && indexStats(set.candles), traded = set && tradedADay(set.candles)
      if (!set || !stats || !traded) continue
      asOf = Math.max(asOf ?? 0, set.asOf)
      funds.push({ id: s.id, name: set.instrument.name, follows: followsOf(s, cfg), price: stats.last, changePct: stats.changePct, yearPct: stats.returns.at(-1)!.pct, traded })
    }
    return { funds, asOf }
    // counts is what the histories change with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cfg, counts])
}

/** Gold and silver this week. Null when nothing is held. */
export function useMetals(): MetalPlan[] | null {
  const { held } = useHeld()
  const cfg = useConfig(s => s.values.metals)
  const today = istDate(Date.now())
  return useMemo(() => metalPlans(held, cfg, today), [held, cfg, today])
}

/** What is in swing trades and what it is a part of. Null when that is not known. */
export function useSwing(): SwingMoney | null {
  const { held } = useHeld()
  const trades = useJournal(s => s.trades)
  const capital = useConfig(s => s.values.sizing.capital)
  return useMemo(() => swingMoney(held, trades, capital), [held, trades, capital])
}

/** The stocks you are in as swing trades with real money, with the prices that tell which move together. */
export function useBets(): Bet[] {
  const { held } = useHeld()
  const trades = useJournal(s => s.trades)
  // What heldSet reads.
  const sets = useLive(s => s.sets)
  const extras = useLive(s => s.extras)
  const counts = useMarket(s => s.market.counts)
  return useMemo(() => [...swingParts(held, trades)].map(([id, { name, paise }]) => {
    const set = heldSet(id)
    return { id, name, paise, sector: sectorOf(id, set), candles: set?.candles ?? [] }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [held, trades, sets, extras, counts])
}

/** The group shown in the watchlist. Outside the screen, so it survives opening a stock and coming back. */
export const useGroup = create<{ group: ShortlistStatus | 'all' }>(() => ({ group: 'all' }))

/** The market mood and the index it is from. Demo prices have a mood of their own, from the demo index. */
export function useRegime(demo: boolean): { regime: Regime | null; name: string } {
  const cfg = useConfig(s => s.values.regime)
  const listed = useConfig(s => s.values.market.indices.find(i => i.id === cfg.index)?.name)
  const shared = useMarket(s => s.indexHistory.get(cfg.index))
  const made = useLive(s => (s.benchmark && isSynthetic(s.benchmark.source) ? s.benchmark.candles : undefined))
  const candles = demo ? made : shared?.candles
  const regime = useMemo(() => (candles ? marketRegime(candles, cfg) : null), [candles, cfg])
  return { regime, name: demo ? 'The demo index' : shared?.name ?? listed ?? cfg.index }
}

/** What the trades you took leave room for. Null when they are not known on this device. */
export function useBook(): Book | null {
  const { trades, reviews } = useJournal()
  const known = useHoldings(s => s.open === true) || trades.length > 0
  const today = istDate(Date.now())
  return useMemo(() => (known ? bookOf(trades, today, reviews) : null), [known, trades, reviews, today])
}

/** Your rules, and the market mood and trades that go with these prices. Demo prices know nothing of your real trades. */
export function useRules(demo: boolean): RuleInput {
  const { sizing, charges, limits, regime: regimeRules } = useConfig(s => s.values)
  const own = useBook()
  const book = demo ? null : own
  const money = useSwing()
  const swing = demo ? null : money
  const { regime } = useRegime(demo)
  return useMemo(() => ({ sizing, charges, regimeRules, regime, limits, book, swing }), [sizing, charges, regimeRules, regime, limits, book, swing])
}

export type Judged = TradePlan & Ruled & { kind: string }
/** Every strategy's view of one stock, and whether your rules allow it. */
export function judge(set: CandleSet, rules: RuleInput): Judged[] {
  const ctx = makeContext(set, null)
  const { id, exchange } = set.instrument
  const at = { lot: isSynthetic(set.source) ? undefined : listingFor(id).lot, exchange, day: istDate(Date.now()), worst: worstOpening(set.candles, rules.sizing.gapDays) }
  const rr: [number, number] = [rules.sizing.rr1, rules.sizing.rr2]
  return STRATEGIES.map((st: Strategy) => { const plan = st.evaluate(set, { rr }, ctx); return { ...plan, ...applyRules(plan, at, rules), kind: st.kind } })
}

export interface WatchRow {
  item: ShortlistItem
  /** What it is called, when it is an index. An index has no set, plan or note of a setup. */
  index?: string
  /** Undefined until its exchange's data is on this device. */
  set: CandleSet | undefined
  last: number
  changePct: number
  spark: number[]
  plan: Judged | undefined
  note: string
  /** An entry is open now that your rules allow, on a stock you have not rejected, that is not under surveillance or stuck at its upper limit. */
  needsYou: boolean
}

/** The watchlist with prices and what the strategies say, the most pressing first. */
export function useWatchRows(): WatchRow[] {
  const items = useWatchlist(s => s.shortlist)
  const sets = useLive(s => s.sets)
  const extras = useLive(s => s.extras)
  const counts = useMarket(s => s.market.counts)
  const levels = useLive(s => s.indexLevels)
  const histories = useMarket(s => s.indexHistory)
  const demoOn = useConnection(s => isSynthetic(s.source))
  const real = useRules(false)
  const demo = useRules(true)
  const fundRules = useConfig(s => s.values.funds)
  const listed = useMarket(s => s.searchIndex) // what isFundAt reads
  const watched = useMarket(s => s.surveillance) // what watchFor reads
  return useMemo(() => {
    const now = Date.now()
    const rows = items.map((item): WatchRow => {
      if (isIndex(item.instrumentId)) {
        const level = demoOn ? undefined : levels.find(l => l.id === item.instrumentId)
        const candles = histories.get(item.instrumentId)?.candles ?? []
        const average = indexStats(candles)?.sma50
        return {
          item, set: undefined, index: indexName(item.instrumentId) ?? item.instrumentId.slice(4), plan: undefined, needsYou: false,
          last: level?.ltp ?? 0, changePct: level?.prevClose ? (level.ltp / level.prevClose - 1) * 100 : 0, spark: level ? candles.slice(-30).map(x => x.c) : [],
          note: demoOn ? 'Index, not shown beside demo prices' : level && average ? `Index, ${level.ltp >= average ? 'above' : 'below'} its 50-day average` : 'Index',
        }
      }
      const set = setFor(item.instrumentId)
      const c = set?.candles
      if (!set || !c || c.length < 2) return { item, set: undefined, last: 0, changePct: 0, spark: [], plan: undefined, note: '', needsYou: false }
      // The setups are for companies, so a fund has no plan and never needs you.
      if (!isSynthetic(set.source) && isFundAt(item.instrumentId, set.instrument.name)) {
        const { last, changePct, fromHighPct } = indexStats(c)!
        const follows = followsOf({ sym: set.instrument.symbol, name: set.instrument.name }, fundRules)
        return { item, set, last, changePct: changePct ?? 0, spark: c.slice(-30).map(x => x.c), plan: undefined, needsYou: false, note: `${follows ? `Follows ${follows.name}` : 'Fund'}, ${fromHighPct > -0.05 ? 'at its high' : `${Math.abs(fromHighPct).toFixed(1)}% under its high`}` }
      }
      const plan = bestPlan(judge(set, isSynthetic(set.source) ? demo : real))
      const last = c[c.length - 1].c
      const open = !!plan && !plan.refusal && entryOpen(plan, now)
      const wait = open ? holdOff(!isSynthetic(set.source) && !!watchFor(item.instrumentId), circuitLock(c)) : null
      return {
        item, set, last, plan, changePct: (last / c[c.length - 2].c - 1) * 100, spark: c.slice(-30).map(x => x.c),
        note: `${stockNote(plan, plan?.kind ?? '', c, now)}${wait ? `, but ${wait}` : ''}`, needsYou: open && !wait && item.status !== 'rejected',
      }
    })
    const rank = (r: WatchRow) => watchRank({ rejected: r.item.status === 'rejected', needsYou: r.needsYou, open: !!r.plan && entryOpen(r.plan, now), forming: r.plan?.state === 'setup_forming' })
    return rows.sort((a, b) => rank(a) - rank(b))
    // sets, extras and counts are what setFor reads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, sets, extras, counts, real, demo, levels, histories, demoOn, fundRules, listed, watched])
}

import { create } from 'zustand'
import type { LongTest } from '../../api/_lib/data/longTest'
import { firstDay, report, signalsOf, summaryOf, trackOf, type Rules, type Signal, type Summary, type Track } from '../domain/backtest'
import { STRATEGIES } from '../domain/trade'
import type { CandleSet } from '../domain/types'
import { toCandleSet } from '../market/client'
import { fetchOutput } from '../market/private'
import { isSynthetic } from '../providers/registry'
import { useConfig } from './config'
import { useConnection } from './connection'
import { useLive } from './live'
import { historyOf, loadMarketData, nseNamesNow, useMarket } from './market'
import { errText } from './problems'

/** Reports by strategy id, with `all` for the strategies sharing one account. */
export interface TestResult { demo: boolean; stocks: number; signals: number; ranAt: number; version: number | null; reports: Record<string, Summary | null> }
interface BacktestState {
  progress: number | null
  error: string | null
  result: TestResult | null
  /** The server's test of all years. Undefined until asked for, null when there is none. */
  long: LongTest | null | undefined
  longProblem: string | null
}
export const useBacktest = create<BacktestState>(() => ({ progress: null, error: null, result: null, long: undefined, longProblem: null }))
const set = useBacktest.setState

/** Get the last finished test of all years. Private, so only when signed in. */
export async function loadLongTest() {
  try { set({ long: (await fetchOutput<LongTest>('backtest')).output, longProblem: null }) } catch (e) { set({ longProblem: errText(e) }) }
}

/** Lets the screen draw between two pieces of work. */
const breathe = () => new Promise(r => setTimeout(r))
/** How long to work before that, in milliseconds. */
const SLICE = 12

/** Test the strategies on the prices of this device: every NSE stock of the end-of-day data, or the demo stocks. */
export async function runBacktest() {
  if (useBacktest.getState().progress !== null) return
  const { source } = useConnection.getState()
  const demo = isSynthetic(source)
  const { values, version } = useConfig.getState()
  set({ progress: 0, error: null })
  try {
    if (!demo && !(await loadMarketData(['NSE']))) throw new Error('The market data could not be loaded.')
    const history = demo ? undefined : historyOf('NSE'), names = nseNamesNow(), own = useLive.getState().sets
    const index = (demo ? useLive.getState().benchmark?.candles : useMarket.getState().indexHistory.get(values.regime.index)?.candles) ?? []
    const rules: Rules = { sizing: values.sizing, charges: values.charges, limits: values.limits, regimeRules: values.regime, backtest: values.backtest }
    const from = firstDay(index, rules)
    if (!from) throw new Error(`It needs more than ${values.regime.slowDays} days of the index, to know the market mood.`)
    const ids = demo ? [...own.keys()] : Object.keys(history?.stocks ?? {})
    const tracks = new Map<string, Track>()
    const signals: Signal[] = []
    let since = performance.now(), funds = 0
    for (const [i, id] of ids.entries()) {
      const s: CandleSet | null | undefined = demo ? own.get(id) : toCandleSet(history!, id, names, true)
      if (s?.instrument.fund) funds++
      const found = s ? signalsOf(s, STRATEGIES, [values.sizing.rr1, values.sizing.rr2], from, values.scanners, history?.stocks[id]?.board && [['', ''], ...history.stocks[id].board]) : []
      // Only the prices of stocks that are ever bought are kept.
      if (found.length) { signals.push(...found); tracks.set(id, trackOf(s!)) }
      if (performance.now() - since > SLICE) {
        set({ progress: (i / ids.length) * 0.9 })
        await breathe()
        if (useConnection.getState().source !== source) return set({ progress: null })
        since = performance.now()
      }
    }
    const reports: TestResult['reports'] = {}
    for (const [i, id] of ['all', ...STRATEGIES.map(s => s.id)].entries()) {
      set({ progress: 0.9 + i * 0.03 })
      await breathe()
      const r = report(id === 'all' ? signals : signals.filter(s => s.strategy.id === id), id => tracks.get(id)!, index, rules)
      reports[id] = r && summaryOf(r)
    }
    if (useConnection.getState().source !== source) return set({ progress: null })
    set({ progress: null, result: { demo, stocks: ids.length - funds, signals: signals.length, ranAt: Date.now(), version, reports } })
  } catch (e) { set({ progress: null, error: errText(e) }) }
}

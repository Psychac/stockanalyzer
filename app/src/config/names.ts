import type { Config } from './schema.js'

/** What each value is called on screen, in the forms and in the history. */
export const NAMES = {
  capital: 'Capital for trading', riskPct: 'Risk per trade', maxPositionPct: 'Most in one stock', rr1: 'First target, times risk', rr2: 'Second target, times risk', minNetReward: 'Least reward after charges, times loss', gapDays: 'Worst opening drop within, sessions',
  maxOpen: 'Most open trades', maxOpenRiskPct: 'Most risk in all open trades', maxMonthLossPct: 'Stop for the month after losing', maxFallPct: 'Pause after a fall of', maxSwingPct: 'Most in swing trades', maxStockPct: 'Most in one company', maxSectorPct: 'Most in one sector', weakAverage: 'Weak below the average of, days', weakSessions: 'Weak after, sessions', weakFallPct: 'Weak when under its high by', weakHighSessions: 'Highest price within, sessions', staleDays: 'Ask about an account after, days',
  newDays: 'Too new to compare, under days', unlistedDays: 'Days without a price before listing', yardstick: 'Index your money is compared with', comingDays: 'Show what comes up within, days', taxWaitDays: 'Wait for a lower tax at most, days',
  parted: 'Companies that parted',
  alikePct: 'Same bet when moves match, %', days: 'Sessions to compare', minDays: 'Fewest sessions to compare', splitPct: 'Move taken for a split, %',
  goldPct: 'Gold, part of holdings', goldBand: 'Gold may differ by', goldWeekly: 'Gold you buy each week', silverPct: 'Silver, part of holdings', silverBand: 'Silver may differ by', silverWeekly: 'Silver you buy each week', belowTimes: 'Buy more when below, times usual', sellBands: 'Suggest selling above, times the difference',
  thinTurnover: 'Thinly traded below, ₹ a day', follows: 'What funds follow',
  slippagePct: 'Orders filled worse by, %', firstTargetPct: 'Sold at the first target, %', holdoutPct: 'Judged separately, latest % of days', minTrades: 'Weak with fewer trades than', minYears: 'Weak with fewer years than', luckyTrades: 'Best trades left out to test for luck',
  index: 'Index for the market mood', fastDays: 'Fast average, days', slowDays: 'Slow average, days', turnSessions: 'Average is falling against, sessions ago', holdSessions: 'Mood changes after, sessions', cautionRiskPct: 'Risk in Caution, % of usual',
  minPrice: 'Lowest share price', minAvgTradedValueCr: 'Least traded a day', includeSme: 'Include SME stocks', skipT2t: 'Leave out trade-for-trade stocks', skipLocked: 'Leave out stocks at a price limit', includeWatched: 'Include stocks under surveillance', includeUnchecked: 'Include stocks with unknown surveillance status',
  trend: 'Trend alignment', relStrength: 'Relative strength', volume: 'Volume confirmation', momentum: 'Momentum',
  admitTurnover: 'Add a stock at', keepTurnover: 'Drop a stock below', recentSessions: 'Recent sessions', waitDays: 'Wait for a missing file', indices: 'Indices', nightly: 'Nightly jobs', fromYear: 'Oldest year to read', shards: 'Files per exchange', atOnce: 'Days read at the same time', matchDays: 'Same company when away for less than, days', renewDays: 'Bring up to date after, days', staleSec: 'Prices are stale after', longTermMonths: 'Long-term after, months', broker: 'Broker for charges', brokers: 'Broker rates', common: 'Rates at every broker', slabPct: 'Your highest tax slab', sttPct: 'Securities transaction tax', years: 'Tax rates', kinds: 'How stocks are taxed', words: 'Words in fund names',
} as const
export type SettingName = keyof typeof NAMES
export const RANKING = ['trend', 'relStrength', 'volume', 'momentum'] as const satisfies readonly (keyof Config['scanners']['ranking'])[]

const show = (v: unknown) => (typeof v === 'number' ? v.toLocaleString('en-IN') : typeof v === 'boolean' ? (v ? 'on' : 'off') : 'none')

/** What a save changed, in words, for the history: "Risk per trade 1 to 2". */
export function changesBetween(before: object, after: object): string {
  const out: string[] = []
  const walk = (a: Record<string, unknown>, b: Record<string, unknown>) => {
    for (const [k, v] of Object.entries(b)) {
      if (JSON.stringify(a[k]) === JSON.stringify(v)) continue
      if (v && typeof v === 'object' && !Array.isArray(v)) walk((a[k] ?? {}) as Record<string, unknown>, v as Record<string, unknown>)
      else out.push(`${NAMES[k as SettingName] ?? k}${Array.isArray(v) ? '' : ` ${show(a[k])} to ${show(v)}`}`)
    }
  }
  walk(before as Record<string, unknown>, after as Record<string, unknown>)
  const text = out.join('; ')
  return text.length > 200 ? `${text.slice(0, 199)}…` : text
}

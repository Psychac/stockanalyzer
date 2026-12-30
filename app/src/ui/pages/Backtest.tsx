import { useState, type ComponentProps } from 'react'
import type { Measure, Report } from '../../domain/backtest'
import { resultOf } from '../../domain/journal'
import type { Refusal } from '../../domain/rules'
import { STRATEGIES } from '../../domain/trade'
import { company } from '../../domain/words'
import { runBacktest, useBacktest } from '../../stores/backtest'
import { useConfig } from '../../stores/config'
import { useCurrentEntry } from '../../stores/connection'
import { back } from '../../stores/nav'
import { AreaLine, Disclaimer, Facts, Icon, PageTitle, Progress, Segmented } from '../components/bits'
import { dateMs, dateOnly, dateTime, pct, rupees, tone } from '../format'

const REFUSED: Record<Refusal['rule'], string> = { regime: 'market in Risk-off', drawdown: 'pause after a fall', month: 'loss limit for the month', open: 'too many open trades', risk: 'too much open risk', swing: 'too much in swing trades', reward: 'too little reward after charges' }
const many = (n: number) => n.toLocaleString('en-IN')
const signed = (paise: number) => `${paise < 0 ? '−' : ''}${rupees(Math.abs(paise) / 100)}`

/** Would these strategies have made money? */
export function BacktestPage() {
  const { progress, error, result } = useBacktest()
  const demo = !!useCurrentEntry()?.synthetic
  const [pick, setPick] = useState('all')
  const shown = result?.demo === demo ? result : null
  const r = shown?.reports[pick]
  return (
    <>
      <button className="icon-btn -ml-2.5" aria-label="Back" onClick={() => back('swing')}><Icon name="back" /></button>
      <PageTitle title="Test the strategies">Replays past days with your own rules, charges and limits, to see if the plans would have made money.</PageTitle>
      <section className="card mt-4">
        {progress !== null ? <><p role="status">Testing…</p><Progress value={progress} /></> : (
          <>
            <p className="text-mute">{shown ? `Tested ${many(shown.stocks)} ${demo ? 'demo stocks' : 'NSE stocks'} on ${dateTime(shown.ranAt)}, ${many(shown.signals)} signals.` : `Uses the ${demo ? 'demo prices' : 'end-of-day prices of all NSE stocks'} on this device. It takes a few seconds.`}</p>
            <button className={`btn mt-3 w-full ${shown ? '' : 'btn-primary'}`} onClick={() => void runBacktest()}>{shown ? 'Test again' : 'Test'}</button>
          </>
        )}
        {error && <p role="status" className="mt-2 text-sm text-down">Not tested: {error}</p>}
      </section>
      {shown && (
        <>
          <div className="mt-3"><Segmented label="Strategy" value={pick} onPick={setPick} options={[{ key: 'all', label: 'Together' }, ...STRATEGIES.map(s => ({ key: s.id, label: s.kind }))]} /></div>
          {r ? <Result r={r} demo={demo} /> : <p className="mt-4 px-1 text-mute">There are too few days to test.</p>}
        </>
      )}
      <Disclaimer />
    </>
  )
}

type Fact = NonNullable<ComponentProps<typeof Facts>['items'][number]>
const facts = (m: Measure, index: string): Fact[] => [
  ['Made', pct(m.returnPct, 1), tone(m.returnPct)], [index, pct(m.index.returnPct, 1), tone(m.index.returnPct)],
  m.yearlyPct !== null && ['A year', pct(m.yearlyPct, 1), tone(m.yearlyPct)], m.index.yearlyPct !== null && [`${index}, a year`, pct(m.index.yearlyPct, 1), tone(m.index.yearlyPct)],
  ['Worst fall', pct(m.worstFallPct, 1)], [`Worst fall, ${index}`, pct(m.index.worstFallPct, 1)],
]

function Result({ r, demo }: { r: Report; demo: boolean }) {
  const market = useConfig(s => s.values.market.indices.find(i => i.id === s.values.regime.index)?.name)
  const { holdoutPct, slippagePct, firstTargetPct } = useConfig(s => s.values.backtest)
  const index = demo ? 'Demo index' : market ?? 'The index'
  const { all, latest, run } = r
  const s = all.stats
  const refused = Object.entries(run.refused) as [Refusal['rule'], number][]
  const best = run.trades.map(t => ({ t, r: resultOf(t) })).filter(x => x.r.r !== null).sort((a, b) => b.r.netPaise - a.r.netPaise)
  return (
    <div className="wide:grid wide:grid-cols-2 wide:items-start wide:gap-x-3">
      <div>
        <section className="card mt-3" aria-label="Result">
          <h2 className="card-title">{!s ? 'No finished trades' : r.doubts.length ? 'Not proven' : 'Held up in this test'}</h2>
          {!s && <p className="mt-1 text-mute">No trade that your rules allow was finished in these days.</p>}
          {r.doubts.length > 0 && <ul className="mt-2 space-y-1.5 rounded-xl bg-hint p-3 text-sm">{r.doubts.map(d => <li key={d}>{d}</li>)}</ul>}
          {!demo && <p className="mt-2 text-sm text-mute">Only stocks that trade enough today are in this data. Those that failed or faded away are missing, which makes the past look better than it was.</p>}
          <div className="-mx-[18px] mt-3"><AreaLine values={run.curve.map(p => p.equityPaise)} /></div>
          <p className="note">{dateOnly(dateMs(all.from))} to {dateOnly(dateMs(all.to))}, {many(all.sessions)} trading days.</p>
          <Facts items={facts(all, index)} />
        </section>
        <section className="card mt-3">
          <h2 className="card-title">The latest {holdoutPct}% of the days</h2>
          <p className="note mt-1">From {dateOnly(dateMs(latest.from))}. A strategy that only did well before then may have stopped working.</p>
          <Facts items={[...facts(latest, index), ['Finished trades', many(latest.stats?.closed ?? 0)]]} />
        </section>
      </div>
      <div>
        {s && (
          <section className="card mt-3">
            <h2 className="card-title">{many(s.closed)} finished trade{s.closed === 1 ? '' : 's'}</h2>
            <Facts items={[
              ['Won', `${many(s.wins)}, ${Math.round(s.winPct)}%`], ['True share of wins, probably', `${Math.round(s.winRange[0])} to ${Math.round(s.winRange[1])}%`],
              ['Average, times the risk', s.averageR.toFixed(2), tone(s.averageR)], ['True average, probably', s.rRange ? `${s.rRange[0].toFixed(2)} to ${s.rRange[1].toFixed(2)}` : 'Not known from one trade'],
              ['Made, after charges', signed(s.netPaise), tone(s.netPaise)], ['Charges paid', rupees(all.chargesPaise / 100)],
              ['Longest time below a high', `${many(all.longestFall)} trading days`], all.sharpe !== null && ['Sharpe ratio', all.sharpe.toFixed(2)],
            ]} />
            <details className="mt-1.5">
              <summary className="btn-text list-none">Best and worst trades</summary>
              <ul className="divide-y divide-line text-sm">
                {[...new Set([...best.slice(0, 3), ...best.slice(-3)])].map(({ t, r: x }) => <li key={t.id} className="flex justify-between gap-3 py-2"><span className="min-w-0">{company(t.name)}<span className="block text-[13px] text-mute">{dateOnly(dateMs(t.opened))} to {dateOnly(dateMs(x.closed!))}</span></span><span className={`shrink-0 font-semibold ${tone(x.netPaise)}`}>{signed(x.netPaise)}</span></li>)}
              </ul>
            </details>
          </section>
        )}
        <section className="card mt-3">
          <h2 className="card-title">What was not bought</h2>
          <p className="mt-1.5 text-mute">{many(run.skipped)} order{run.skipped === 1 ? ' was' : 's were'} not filled, as the opening was outside the range or the stock was stuck at one price.{refused.length > 0 && ` Your rules refused ${refused.map(([k, n]) => `${many(n)} for ${REFUSED[k]}`).join(', ')}.`}{r.open > 0 && ` ${many(r.open)} trade${r.open === 1 ? ' was' : 's were'} still open at the end.`}{run.vanished > 0 && ` ${many(run.vanished)} ended because the stock had no more prices.`}</p>
          <details className="mt-1">
            <summary className="btn-text list-none">How it is tested</summary>
            <p className="note">A signal at the close is bought at the next opening, if that is inside the plan&rsquo;s range. Every such order and every stop is filled {slippagePct}% worse than its price, with your broker&rsquo;s charges. {firstTargetPct}% is sold at the first target, the rest at the second. If one day reached both the stop and a target, the stop counts. A trade that reaches neither is sold after {STRATEGIES.map(x => `${x.maxHold} trading days (${x.kind.toLowerCase()})`).join(' or ')}. Idle money earns nothing. Tax is not counted.</p>
          </details>
        </section>
      </div>
    </div>
  )
}

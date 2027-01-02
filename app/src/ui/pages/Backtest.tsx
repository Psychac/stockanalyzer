import { useEffect, useState, type ComponentProps } from 'react'
import type { Measure, Summary } from '../../domain/backtest'
import type { Refusal } from '../../domain/rules'
import { STRATEGIES } from '../../domain/trade'
import { company } from '../../domain/words'
import { loadLongTest, runBacktest, useBacktest } from '../../stores/backtest'
import { useAuth } from '../../market/auth'
import { useConfig } from '../../stores/config'
import { runNow, useJobs } from '../../stores/jobs'
import { useCurrentEntry } from '../../stores/connection'
import { back } from '../../stores/nav'
import { AreaLine, Disclaimer, Facts, PageTitle, Progress } from '../components/bits'
import { Icon } from '../components/icon'
import { Choice, Skeleton } from '../components/parts'
import { SignIn } from '../components/SignIn'
import { dateMs, dateOnly, dateTime, pct, rupees, tone } from '../format'

const REFUSED: Record<Refusal['rule'], string> = { regime: 'market in Risk-off', drawdown: 'pause after a fall', month: 'loss limit for the month', open: 'too many open trades', risk: 'too much open risk', swing: 'too much in swing trades', reward: 'too little reward after charges' }
const many = (n: number) => n.toLocaleString('en-IN')
const signed = (paise: number) => `${paise < 0 ? '−' : ''}${rupees(Math.abs(paise) / 100)}`

/** Would these strategies have made money? */
export function BacktestPage() {
  const demo = !!useCurrentEntry()?.synthetic
  const [here, setHere] = useState(false)
  return (
    <>
      <button className="icon-btn -ml-2.5" aria-label="Back" onClick={() => back('strategies')}><Icon name="back" /></button>
      <PageTitle title="Test the strategies">Replays past days with your own rules, charges and limits, to see if the plans would have made money.</PageTitle>
      {!demo && <div className="mt-4"><Choice label="Which prices" value={here ? 'here' : 'long'} onPick={k => setHere(k === 'here')} options={[{ key: 'long', label: 'All years' }, { key: 'here', label: 'The last year' }]} /></div>}
      {demo || here ? <HereTest demo={demo} /> : <LongView />}
      <Disclaimer test />
    </>
  )
}

/** The server's test: every year there is, and every company there was. */
function LongView() {
  const auth = useAuth()
  // Development serves the jobs without a sign-in.
  const open = auth.signedIn || import.meta.env.DEV
  const { long, longProblem } = useBacktest()
  const { running, message } = useJobs()
  const version = useConfig(s => s.version)
  const working = running === 'backtest'
  useEffect(() => { if (open) void loadLongTest() }, [open])
  if (!open) return <section className="card mt-3"><SignIn why="Sign in to see the test of all years." /></section>
  const test = async () => { await runNow('backtest', {}); await loadLongTest() }
  return (
    <>
      <section className="card mt-3">
        {long === undefined && !longProblem ? <Skeleton className="h-16" /> : (
          <p className="text-quiet">{long ? `Tested ${many(long.stocks)} NSE companies on ${dateTime(long.ranAt)}, ${many(long.gone)} of them gone since, ${many(long.signals)} signals.` : longProblem ?? 'Not tested yet. It uses the older prices, so those must be collected first, under Settings, Data and jobs.'}</p>
        )}
        {long && long.version !== version && !working && <p className="mt-2 text-small text-ink">You saved settings since then, so a new test can come out differently.</p>}
        {working ? <p role="status" className="mt-3">Testing all years… This takes some minutes. Keep the app open.</p>
          : <button className={`btn mt-3 w-full ${long ? '' : 'btn-primary'}`} disabled={running !== null} onClick={() => void test()}>{long ? 'Test again' : 'Test all years'}</button>}
        {!working && message && !message.ok && <p role="status" className="mt-2 text-small text-ink">{message.text}</p>}
      </section>
      {long && <Reports reports={long.reports} long demo={false} />}
    </>
  )
}

/** The test on this device. */
function HereTest({ demo }: { demo: boolean }) {
  const { progress, error, result } = useBacktest()
  const shown = result?.demo === demo ? result : null
  return (
    <>
      <section className="card mt-3">
        {progress !== null ? <><p role="status">Testing…</p><Progress value={progress} /></> : (
          <>
            <p className="text-quiet">{shown ? `Tested ${many(shown.stocks)} ${demo ? 'demo stocks' : 'NSE stocks'} on ${dateTime(shown.ranAt)}, ${many(shown.signals)} signals.` : `Uses the ${demo ? 'demo prices' : 'end-of-day prices of all NSE stocks'} on this device. It takes a few seconds.`}</p>
            <button className={`btn mt-3 w-full ${shown ? '' : 'btn-primary'}`} onClick={() => void runBacktest()}>{shown ? 'Test again' : 'Test'}</button>
          </>
        )}
        {error && <p role="status" className="mt-2 text-small font-semibold text-ink">Not tested: {error}</p>}
      </section>
      {shown && <Reports reports={shown.reports} demo={demo} />}
    </>
  )
}

function Reports({ reports, demo, long }: { reports: Record<string, Summary | null>; demo: boolean; long?: boolean }) {
  const [pick, setPick] = useState('all')
  const r = reports[pick]
  return (
    <>
      <div className="mt-3"><Choice label="Strategy" value={pick} onPick={setPick} options={[{ key: 'all', label: 'Together' }, ...STRATEGIES.map(s => ({ key: s.id, label: s.kind }))]} /></div>
      {r ? <Result r={r} demo={demo} long={long} /> : <p className="mt-4 text-quiet">There are too few days to test.</p>}
    </>
  )
}

type Fact = NonNullable<ComponentProps<typeof Facts>['items'][number]>
const facts = (m: Measure, index: string): Fact[] => [
  ['Made', pct(m.returnPct, 1), tone(m.returnPct)], [index, pct(m.index.returnPct, 1), tone(m.index.returnPct)],
  m.yearlyPct !== null && ['A year', pct(m.yearlyPct, 1), tone(m.yearlyPct)], m.index.yearlyPct !== null && [`${index}, a year`, pct(m.index.yearlyPct, 1), tone(m.index.yearlyPct)],
  ['Worst fall', pct(m.worstFallPct, 1)], [`Worst fall, ${index}`, pct(m.index.worstFallPct, 1)],
]

function Result({ r, demo, long }: { r: Summary; demo: boolean; long?: boolean }) {
  const market = useConfig(s => s.values.market.indices.find(i => i.id === s.values.regime.index)?.name)
  const { holdoutPct, slippagePct, firstTargetPct } = useConfig(s => s.values.backtest)
  const index = demo ? 'Demo index' : market ?? 'The index'
  const { all, latest } = r
  const s = all.stats
  const refused = Object.entries(r.refused) as [Refusal['rule'], number][]
  return (
    <div className="wide:grid wide:grid-cols-2 wide:items-start wide:gap-x-3">
      <div>
        <section className="card mt-3" aria-label="Result">
          <h2 className="card-title">{!s ? 'No finished trades' : r.doubts.length ? 'Not proven' : 'Held up in this test'}</h2>
          {!s && <p className="mt-1 text-quiet">No trade that your rules allow was finished in these days.</p>}
          {r.doubts.length > 0 && <ul className="mt-2 space-y-1.5 notice">{r.doubts.map(d => <li key={d}>{d}</li>)}</ul>}
          {!demo && <p className="mt-2 text-small text-quiet">{long ? 'Companies that failed or faded away are included, up to their last price. Whether an exchange was watching a stock is not known for the past, so some of these trades are ones you would not be shown today.' : 'Only stocks that trade enough today are in this data. Those that failed or faded away are missing, which makes the past look better than it was.'}</p>}
          <div className="-mx-5 mt-3"><AreaLine values={r.curve} /></div>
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
        {r.years.length > 2 && (
          <section className="card mt-3">
            <h2 className="card-title">Year by year</h2>
            <table className="mt-2 w-full text-small">
              <thead><tr className="text-left text-small text-quiet"><th scope="col" className="py-1 font-normal">Year</th><th scope="col" className="py-1 text-right font-normal">Made</th><th scope="col" className="py-1 text-right font-normal">{index}</th></tr></thead>
              <tbody className="divide-y divide-line">
                {[...r.years].reverse().map(y => <tr key={y.year}><th scope="row" className="py-2 text-left font-normal">{y.year}</th><td className={`text-right font-semibold ${tone(y.returnPct)}`}>{pct(y.returnPct, 1)}</td><td className={`text-right ${tone(y.indexPct)}`}>{pct(y.indexPct, 1)}</td></tr>)}
              </tbody>
            </table>
          </section>
        )}
        {s && (
          <section className="card mt-3">
            <h2 className="card-title">{many(s.closed)} finished trade{s.closed === 1 ? '' : 's'}</h2>
            <Facts items={[
              ['Won', `${many(s.wins)}, ${Math.round(s.winPct)}%`], ['True share of wins, probably', `${Math.round(s.winRange[0])} to ${Math.round(s.winRange[1])}%`],
              ['Average, times the risk', s.averageR.toFixed(2), tone(s.averageR)], ['True average, probably', s.rRange ? `${s.rRange[0].toFixed(2)} to ${s.rRange[1].toFixed(2)}` : 'Not known from one trade'],
              ['Made, after charges', signed(s.netPaise), tone(s.netPaise)], all.years < 1 ? ['Charges paid', rupees(all.chargesPaise / 100)] : ['Charges, of your money a year', `${all.chargesPct.toFixed(1)}%`],
              all.years >= 1 && ['Bought a year, times your money', all.turnover.toFixed(1)],
              ['Longest time below a high', `${many(all.longestFall)} trading days`], all.sharpe !== null && ['Sharpe ratio', all.sharpe.toFixed(2)],
            ]} />
            <details className="mt-1.5">
              <summary className="btn-text list-none">Best and worst trades</summary>
              <ul className="divide-y divide-line text-small">
                {r.samples.map(t => <li key={t.id} className="flex justify-between gap-3 py-2"><span className="min-w-0">{company(t.name)}<span className="block text-small text-quiet">{dateOnly(dateMs(t.opened))} to {dateOnly(dateMs(t.closed))}</span></span><span className={`shrink-0 font-semibold ${tone(t.netPaise)}`}>{signed(t.netPaise)}</span></li>)}
              </ul>
            </details>
          </section>
        )}
        <section className="card mt-3">
          <h2 className="card-title">What was not bought</h2>
          <p className="mt-1.5 text-quiet">{many(r.skipped)} order{r.skipped === 1 ? ' was' : 's were'} not filled, as the opening was outside the range or the stock was stuck at one price.{refused.length > 0 && ` Your rules refused ${refused.map(([k, n]) => `${many(n)} for ${REFUSED[k]}`).join(', ')}.`}{r.open > 0 && ` ${many(r.open)} trade${r.open === 1 ? ' was' : 's were'} still open at the end.`}{r.vanished > 0 && ` ${many(r.vanished)} ended because the stock had no more prices.`}</p>
          <details className="mt-1">
            <summary className="btn-text list-none">How it is tested</summary>
            <p className="note">A signal at the close is bought at the next opening, if that is inside the plan&rsquo;s range. Every such order and every stop is filled {slippagePct}% worse than its price, with your broker&rsquo;s charges. {firstTargetPct}% is sold at the first target, the rest at the second. If one day reached both the stop and a target, the stop counts. A trade that reaches neither is sold after {STRATEGIES.map(x => `${x.maxHold} trading days (${x.kind.toLowerCase()})`).join(' or ')}. Idle money earns nothing. Tax is not counted.{long && ' Charges are those of today for all years, and prices are those of each day, before later splits.'}</p>
          </details>
        </section>
      </div>
    </div>
  )
}

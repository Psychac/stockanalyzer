import { useMemo, useState } from 'react'
import { betWords, listed, sameBet, type Bet } from '../../domain/bets'
import { isSme } from '../../domain/board'
import { buyingDay, exact, orderNote, skipWords } from '../../domain/buying'
import type { RuleInput } from '../../domain/rules'
import { STRATEGIES } from '../../domain/trade'
import type { CandleSet } from '../../domain/types'
import { company, entryOpen, planHeadline, planWords, testWords } from '../../domain/words'
import { isSynthetic } from '../../providers/registry'
import { useConfig } from '../../stores/config'
import { useHoldings } from '../../stores/holdings'
import { listingFor } from '../../stores/market'
import { dateMs, dateOnly, dayLong, price, rupees } from '../format'
import { sectorOf, useBets, usePrices, type Judged } from '../hooks'
import { Facts } from './bits'
import { Checks } from './page'
import { Choice } from './parts'
import { TradeSheet } from './TradeSheet'

/** What a plan says in sentences, or null when there is nothing to plan. Also for one your rules refuse. */
export const wordsOf = (plan: Judged, last: number, now: number) => planWords(plan, plan.shares, plan.riskPct, last, now, plan.costs, plan.high)

/** Breakout or pullback: the plan, and every check with the result on past prices. */
export function Setup({ set, plans, plan, rules, onPick, aside }: { set: CandleSet; plans: Judged[]; plan: Judged; rules: RuleInput; onPick: (id: string) => void; /** On a page about something else, so nothing above says what it sees. */ aside?: boolean }) {
  const now = Date.now()
  const c = set.candles
  const strategy = STRATEGIES.find(s => s.id === plan.strategyId)!
  return (
    <>
      <div className="mt-4"><Choice label="Strategy" value={plan.strategyId} onPick={onPick} options={plans.map(p => ({ key: p.strategyId, label: p.kind, hint: p.refusal && (entryOpen(p, now) || p.state === 'setup_forming') ? 'refused' : entryOpen(p, now) ? 'open' : p.state === 'setup_forming' ? 'forming' : p.state === 'missed_entry' ? 'missed' : 'no setup' }))} /></div>
      {aside && <p className="mt-3 font-semibold">{planHeadline(plan, plan.kind, c, now)}</p>}
      {aside && plan.refusal && <p className="mt-1">{plan.refusal.why}</p>}
      <Plan set={set} plan={plan} rules={rules} now={now} aside={aside} />
      <Checks title="Why" checks={plan.checks.map(x => ({ what: x.label, ok: x.pass, figure: x.detail }))}>
        {plan.state !== 'data_insufficient' && <p className="note mt-1.5">{aside && `${plan.summary} `}Score {Math.round(plan.score)} of 100: the share of checks that pass, by weight, and not a chance of profit.</p>}
        <p className="mt-2 notice font-semibold">{testWords(strategy)}</p>
      </Checks>
    </>
  )
}

function Plan({ set, plan, rules, now, aside }: { set: CandleSet; plan: Judged; rules: RuleInput; now: number; aside?: boolean }) {
  const [taking, setTaking] = useState(false)
  const { charges, regime } = rules
  const { id } = set.instrument
  const demo = isSynthetic(set.source)
  const mayKeep = useHoldings(s => s.open)
  const last = set.candles[set.candles.length - 1]
  const { board, lot } = demo ? {} : listingFor(id)
  const { shares: sizing, costs, riskPct, high, gap } = plan
  const planned = wordsOf(plan, last.c, now)
  const words = plan.refusal ? null : planned
  const brokerName = charges.brokers.find(b => b.id === charges.broker)?.name
  const hasLevels = plan.state !== 'data_insufficient' && plan.riskPerShare > 0
  if (!words && !hasLevels) return null
  return (
    <section aria-label="Plan" className="pt-4">
      {words ? (
        <>
          <h2 className="text-small font-semibold text-quiet">{words.title}</h2>
          <p className="mt-2 text-say font-semibold">
            {words.first && `${words.first} `}{words.buy} Get out below <span>{words.stop}</span>. Aim for <span>{words.targets[0]}</span>{words.targets[1] ? `, then ${words.targets[1]}` : ''}.
          </p>
          <p className="mt-2.5 text-quiet">{words.cost ?? `Your risk and position limits are too small for one ${lot ? `lot of ${lot.toLocaleString('en-IN')} shares` : 'share'} with this stop.`}{isSme(board) && !lot && ' Change the number of shares to whole lots before you order.'}</p>
          {gap && <p className="mt-2 text-quiet">A price can jump past the stop. Its worst opening in the last {rules.sizing.gapDays} sessions was {Math.abs(gap.pct).toFixed(1)}% down; that far below your stop, you would lose about {rupees(gap.lossPaise / 100)} with charges.</p>}
          {high !== null && sizing!.shares > 0 && <Order plan={plan} id={id} high={high} shares={sizing!.shares} now={now} />}
          {regime?.mood === 'caution' && <p className="mt-2 notice">The market is in Caution, so this plan risks {riskPct}% of your capital instead of {rules.sizing.riskPct}%.</p>}
          {!regime && <p className="mt-2 notice">The market mood is not known, so this plan does not take it into account.</p>}
          {!demo && !rules.book && <p className="note mt-2">Your limits on open trades and losses are not checked, as your trades are not known here.</p>}
          {!demo && rules.book && !rules.swing && <p className="note mt-2">Your limit on money in swing trades is not checked until your long-term holdings are under Mine.</p>}
          {!demo && <SameBet set={set} adds={sizing?.capitalNeeded ?? 0} />}
          {/* Otherwise it is one of the two buttons of the page. */}
          {aside && mayKeep && !demo && entryOpen(plan, now) && <div className="mt-3"><button className="btn" onClick={() => setTaking(true)}>I took this trade</button></div>}
          {taking && <TradeSheet stock={{ id, name: set.instrument.name }} plan={plan} onClose={() => setTaking(false)} />}
        </>
      ) : null}
      {hasLevels && (
        <details className="mt-1.5">
          <summary className="btn-text list-none">{planned ? 'All the numbers' : 'Where it would trigger'}</summary>
          {!words && <p className="note">For reference only, not a signal to trade.</p>}
          <Facts items={[
            [plan.entry > last.c ? 'Trigger' : 'Entry', `₹${price(plan.entry)}`], ['Entry zone', `${price(plan.entryZone[0])} to ${price(plan.entryZone[1])}`],
            ['Stop', `₹${price(plan.stop)}`], ['Risk per share', `₹${price(plan.riskPerShare)}`],
            ...plan.targets.map(t => [`Target, ${t.rr} times the risk`, `₹${price(t.price)}`] as const),
            high !== null && ['Most to pay', exact(high)],
            sizing && ['Shares', sizing.shares.toLocaleString('en-IN')], sizing && ['Cost to buy', rupees(sizing.capitalNeeded)],
            sizing && ['Loss if stopped', rupees(sizing.plannedRisk)], sizing && ['Your risk limit', `${rupees(sizing.riskBudget)} (${riskPct}%)`],
            costs && ['Charges if stopped', rupees(costs.stoppedPaise / 100)], costs && ['Loss with charges', rupees(costs.lossPaise / 100)],
            ...(costs?.targets ?? []).map((t, i) => [`Target ${i + 1}, after charges`, `${rupees(t.gainPaise / 100)}, ${t.rr.toFixed(1)}× the loss`] as const),
            sizing && ['Shares limited by', sizing.limitedBy === 'capital' ? 'Position size' : 'Risk limit'],
            ['Usually held', plan.holding], ['Signal from', dateOnly(plan.asOf)], ['Entry valid until about', dateOnly(plan.validUntil)], ['Candles', plan.timeframe === '1D' ? 'Daily' : plan.timeframe],
          ]} />
          <p className="note mt-3">{high !== null && 'Shares, losses and what the targets leave are worked out at the most to pay. '}Charges are {brokerName}&rsquo;s rates for buying and selling once. A price that jumps past the stop costs more. Change your capital and risk under Settings, Risk and sizing.</p>
        </details>
      )}
    </section>
  )
}

/** Only there when this trade would repeat one you are in, or cannot be compared with one. */
function SameBet({ set, adds }: { set: CandleSet; /** Rupees this trade needs. */ adds: number }) {
  usePrices()
  const open = useBets()
  const cfg = useConfig(s => s.values.bets)
  const { id, name } = set.instrument
  const sector = sectorOf(id, set)
  const same = useMemo(() => sameBet({ id, name, sector, candles: set.candles }, open, cfg), [id, name, sector, set.candles, open, cfg])
  const nameOf = (b: Bet) => company(b.name)
  const words = betWords(same, sector, cfg.days, nameOf)
  return (
    <>
      {words && <p className="mt-2 notice">{words} With this trade, {rupees(same.paise / 100 + adds)} would be in it.</p>}
      {same.unknown.length > 0 && <p className="note mt-2">Not checked for being the same bet as {listed(same.unknown.map(nameOf))}: the industry is not known and there are too few prices to compare.</p>}
    </>
  )
}

/** The order for the next session, to copy into a broker's app. Nothing is sent anywhere. */
function Order({ plan, id, high, shares, now }: { plan: Judged; id: string; high: number; shares: number; now: number }) {
  const [copied, setCopied] = useState<'yes' | 'no' | null>(null)
  const day = dayLong(dateMs(buyingDay(plan.asOf, now)))
  const text = orderNote(plan, { id, shares, high, day })
  const copy = () => navigator.clipboard.writeText(text).then(() => setCopied('yes'), () => setCopied('no'))
  return (
    <>
      <p className="mt-2 font-semibold">On {day}: {skipWords(plan, high).replace(/^S/, 's')}</p>
      <details>
        <summary className="btn-text list-none">Order note</summary>
        <p className="rounded-xl bg-soft p-3 text-small whitespace-pre-line select-text">{text}</p>
        <div className="mt-2 flex items-center gap-3"><button className="btn" onClick={() => void copy()}>Copy</button><span role="status" className="text-small text-quiet">{copied === 'yes' ? 'Copied' : copied === 'no' ? 'Not copied. Select the text instead.' : ''}</span></div>
        <p className="note mt-2">Only text for your broker&rsquo;s app. Advofin places no order.</p>
      </details>
    </>
  )
}

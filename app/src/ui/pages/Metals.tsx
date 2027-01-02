import { company } from '../../domain/words'
import type { MetalPlan } from '../../domain/metals'
import { saveSection, useConfig } from '../../stores/config'
import { useHoldings } from '../../stores/holdings'
import { back } from '../../stores/nav'
import { openMarketStock } from '../../stores/stocks'
import { Disclaimer, Facts, PageTitle } from '../components/bits'
import { Icon } from '../components/icon'
import { Empty } from '../components/parts'
import { DraftForm, NumField, useDraft } from '../components/form'
import { Locked } from '../components/Locked'
import { price, rupees } from '../format'
import { useMetals, usePrices } from '../hooks'

const NAME = { gold: 'Gold', silver: 'Silver' }
const money = (paise: number) => rupees(paise / 100)

/** This week in a few words, for the link on Portfolio. */
export function metalsLine(plans: MetalPlan[]): string {
  if (plans.every(p => !p.week)) return 'Set what you usually buy each week'
  const left = plans.filter(p => p.week && p.week.leftPaise > 0).map(p => `${money(p.week!.leftPaise)} of ${p.metal}`)
  return left.length ? `Buy ${left.join(' and ')} this week` : 'Nothing to buy this week'
}

/** What to buy of gold and silver this week, and why. */
export function MetalsPage() {
  const open = useHoldings(s => s.open)
  const plans = useMetals()
  usePrices()
  const bar = <button className="icon-btn -ml-2.5" aria-label="Back" onClick={() => back('portfolio')}><Icon name="back" /></button>
  if (!open && !plans) return <>{bar}<Locked known={open === false} what="holdings" /></>
  return (
    <>
      {bar}
      <PageTitle title="Gold and silver">{plans ? `${metalsLine(plans)}.` : 'How much to buy each week, to keep them the part of your holdings you want.'}</PageTitle>
      {plans ? <div className="wide:grid wide:grid-cols-2 wide:items-start wide:gap-x-3">{plans.map(p => <MetalCard key={p.metal} p={p} />)}</div> : <div className="mt-3"><Empty title="No holdings yet">Add what you own under Portfolio first, shares too: gold and silver are measured against all of it.</Empty></div>}
      {plans && <p className="note mt-3">Before you buy, compare the price with the fund&rsquo;s own value (iNAV) on its website. The app cannot check that yet. A price more than about 1% above it for gold, or 2% for silver, is a reason to wait.</p>}
      <Rules />
      <Disclaimer />
    </>
  )
}

function MetalCard({ p }: { p: MetalPlan }) {
  const times = useConfig(s => s.values.metals.belowTimes)
  const name = NAME[p.metal]
  const range = `${p.range[0]} to ${p.range[1]}%`
  const where = p.state === 'below' ? `below your range of ${range}` : p.state === 'inside' ? `inside your range of ${range}` : `${p.state === 'far' ? 'far ' : ''}above your range of ${range}`
  const so = p.state === 'below' ? `, so buy ${times} times your usual amount` : p.state === 'inside' ? ', so buy your usual amount' : ', so skip it for now'
  const title = !p.week ? name : p.week.leftPaise > 0 ? `Buy ${money(p.week.leftPaise)} of ${p.metal}` : p.week.amountPaise > 0 ? `${name} is done for this week` : `No ${p.metal} this week`
  return (
    <section className="card mt-3" aria-label={name}>
      <h2 className="card-title">{title}</h2>
      <p className="mt-1.5">{name} is {p.pct.toFixed(1)}% of your holdings, {where}{p.week ? so : ''}.</p>
      {p.state === 'far' && <p className="mt-2 notice">Selling about {money(p.sellPaise)} would bring it back to {p.target}%, if the money goes into your other holdings. A sale may cost tax.</p>}
      {!p.week && <p className="mt-2 notice">Set below what you usually buy each week, to see an amount here.</p>}
      {p.fund && p.week && p.week.leftPaise > 0 && <p className="note mt-1.5">{p.fund.units > 0 ? `That is ${p.fund.units.toLocaleString('en-IN')} unit${p.fund.units === 1 ? '' : 's'} of` : 'That is less than one unit of'} <button className="underline underline-offset-4" onClick={() => void openMarketStock(p.fund!.instrumentId)}>{company(p.fund.name)}</button> at ₹{price(p.fund.price)}.</p>}
      <Facts items={[['Worth now', money(p.valuePaise)], ['Meant to be', `${p.target}%`], p.week && ['This week in all', money(p.week.amountPaise)], ['Bought since Monday', money(p.boughtPaise)]]} />
    </section>
  )
}

function Rules() {
  const form = useDraft(useConfig(s => s.values.metals), next => saveSection('metals', next))
  const { draft, patch } = form
  return (
    <section className="card mt-3">
      <h2 className="card-title">Your rules</h2>
      <p className="note mt-1 mb-3">The percentages are of everything under Portfolio. Money elsewhere, such as deposits or funds not entered here, is not counted. Purchases count once you enter them with their date.</p>
      <DraftForm form={form}>
        <div className="grid grid-cols-2 items-end gap-3">
          <NumField name="goldWeekly" value={draft.goldWeekly} onChange={n => patch({ goldWeekly: n })} suffix="₹" />
          <NumField name="silverWeekly" value={draft.silverWeekly} onChange={n => patch({ silverWeekly: n })} suffix="₹" />
          <NumField name="goldPct" value={draft.goldPct} onChange={n => patch({ goldPct: n })} suffix="%" max={100} />
          <NumField name="silverPct" value={draft.silverPct} onChange={n => patch({ silverPct: n })} suffix="%" max={100} />
          <NumField name="goldBand" value={draft.goldBand} onChange={n => patch({ goldBand: n })} suffix="%" max={100} />
          <NumField name="silverBand" value={draft.silverBand} onChange={n => patch({ silverBand: n })} suffix="%" max={100} />
          <NumField name="belowTimes" value={draft.belowTimes} onChange={n => patch({ belowTimes: n })} suffix="×" max={10} />
          <NumField name="sellBands" value={draft.sellBands} onChange={n => patch({ sellBands: n })} suffix="×" max={10} />
        </div>
      </DraftForm>
    </section>
  )
}

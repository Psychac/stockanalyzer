import { useMemo, useState } from 'react'
import { istDate } from '../../domain/time'
import { toCsv, yearName, yearReport, yearsOf, type Group, type Kind, type TaxedSale } from '../../domain/tax'
import { company } from '../../domain/words'
import { saveSection, useConfig } from '../../stores/config'
import { useHoldings } from '../../stores/holdings'
import { go } from '../../stores/nav'
import { save } from '../download'
import { dateMs, dateOnly, price, rupees, tone } from '../format'
import { AskDate } from './AskDate'
import { Empty, Facts, Segmented } from './bits'
import { DraftForm, NumField, useDraft } from './form'

const NAME: Record<Group, string> = {
  equityLong: 'Shares, long-term', equityShort: 'Shares, short-term', otherLong: 'Gold and other funds, long-term', slab: 'Taxed as income',
  intraday: 'Bought and sold on one day', undated: 'Purchase date missing', unmatched: 'Purchase missing',
}
const KINDS: { key: Kind; label: string }[] = [{ key: 'equity', label: 'Shares or share fund' }, { key: 'other', label: 'Gold, silver or foreign fund' }, { key: 'debt', label: 'Debt or liquid fund' }]
const PARTS = ['equityLong', 'equityShort', 'otherLong', 'slab', 'intraday'] as const
const money = (paise: number) => `${paise < 0 ? '−' : ''}${rupees(Math.abs(paise) / 100)}`

/** What was sold in a year, what it gained, and about how much tax that is. */
export default function TaxReport() {
  const { positions, open } = useHoldings()
  const cfg = useConfig(s => s.values.tax)
  const today = istDate(Date.now())
  const years = useMemo(() => yearsOf(positions, today), [positions, today])
  const [chosen, setYear] = useState(years[0])
  const year = years.includes(chosen) ? chosen : years[0]
  const r = useMemo(() => yearReport(positions, year, cfg), [positions, year, cfg])
  if (!open && !positions.length) return <div className="mt-3"><Empty title="Your holdings come first">The report is worked out from what you bought and sold.<div className="mt-4"><button className="btn btn-primary" onClick={() => go('portfolio')}>Portfolio</button></div></Empty></div>

  const e = r.estimate
  const loose = r.sales.filter(s => s.group === 'undated' || s.group === 'unmatched')
  const undated = [...new Map(loose.filter(s => s.group === 'undated').map(s => [s.boughtBy, s])).values()]
  const unmatched = loose.filter(s => s.group === 'unmatched')
  const free = e?.parts.equityLong.freePaise ?? 0
  const allowance = Math.round((cfg.years.filter(y => y.from <= year).sort((a, b) => b.from - a.from)[0]?.equityLongFree ?? 0) * 100)
  return (
    <>
      {years.length > 1 && <div className="mt-3 flex flex-wrap gap-x-1.5" role="group" aria-label="Year">{years.map(y => <button key={y} className="pill" aria-pressed={y === year} onClick={() => setYear(y)}><span>{yearName(y)}</span></button>)}</div>}
      <section className="card mt-3" aria-label="Estimate">
        <h2 className="text-sm font-semibold text-mute">April {year} to March {year + 1}{year === years[0] && ', so far'}</h2>
        {!r.sales.length ? <p className="mt-1.5">Nothing sold in this year.</p> : e ? (
          <>
            <p className="text-[28px] font-semibold leading-tight tracking-[-0.015em]">About {money(e.totalPaise)} tax</p>
            {loose.length > 0 && <p className="mt-1 text-sm text-warn">Without {loose.length} sale{loose.length === 1 ? '' : 's'} listed below.</p>}
            <ul className="mt-2 divide-y divide-line">
              {PARTS.filter(g => r.sales.some(s => s.group === g)).map(g => (
                <li key={g} className="py-2">
                  <div className="flex items-baseline justify-between gap-3"><span className="font-semibold">{NAME[g]}</span><span className={`shrink-0 font-semibold ${tone(r.net[g])}`}>{money(r.net[g])}</span></div>
                  <p className="note">{r.net[g] <= 0 ? 'No gain, so no tax' : [e.parts[g].gainPaise < r.net[g] && `${money(e.parts[g].gainPaise)} after losses`, e.parts[g].freePaise > 0 && `${money(e.parts[g].freePaise)} free of tax`, `${e.parts[g].pct}%: ${money(e.parts[g].taxPaise)}`].filter(Boolean).join(', ')}</p>
                </li>
              ))}
              <li className="flex justify-between gap-3 py-2"><span>Health and education cess</span><span>{money(e.cessPaise)}</span></li>
            </ul>
          </>
        ) : <p className="mt-1.5">There are no tax rates for this year in the config, so only the gains are shown.</p>}
        {e && year === years[0] && free < allowance && <p className="mt-2 text-sm">Until 31 March, {money(allowance - free)} more long-term gain on shares would be free of tax.</p>}
        {e && (e.left.short > 0 || e.left.long > 0 || e.left.intraday > 0) && <p className="mt-2 text-sm">Losses not used this year: {[e.left.short && `${money(e.left.short)} short-term`, e.left.long && `${money(e.left.long)} long-term`, e.left.intraday && `${money(e.left.intraday)} intraday`].filter(Boolean).join(', ')}. They can lower the tax of later years if you file your return on time.</p>}
      </section>

      {(loose.length > 0 || r.old > 0) && (
        <section className="card mt-3">
          <h2 className="card-title">To complete</h2>
          {undated.map(s => <AskDate key={s.boughtBy} id={s.boughtBy!} question={`When did you buy the ${company(s.name)} shares in ${s.account} that you sold?`} />)}
          {unmatched.map(s => <p key={`${s.account}${s.instrumentId}${s.sold}`} className="mt-3 rounded-xl bg-hint p-3 text-sm">{s.quantity.toLocaleString('en-IN')} of {company(s.name)} sold {dateOnly(dateMs(s.sold))} from {s.account}: no entry says when they were bought. <button className="font-semibold underline underline-offset-4" onClick={() => go('stock', s.instrumentId)}>Add the purchase</button></p>)}
          {r.old > 0 && <p className="mt-3 rounded-xl bg-hint p-3 text-sm">{r.old === 1 ? 'One sale is' : `${r.old} sales are`} of shares bought before February 2018. For those the price of 31 January 2018 may count as the cost, which lowers the gain. This is not worked out here.</p>}
        </section>
      )}

      {r.sales.length > 0 && (
        <section className="card mt-3">
          <h2 className="card-title">{r.sales.length} sale{r.sales.length === 1 ? '' : 's'}</h2>
          <p className="note mt-1">Matched with your oldest shares in the same account first. Shares bought the same day go before those.</p>
          <ul className="mt-1 divide-y divide-line">{r.sales.map((s, i) => <li key={i}><SaleRow s={s} /></li>)}</ul>
          <button className="btn mt-3" onClick={() => save(`advofin-tax-${yearName(year)}.csv`, `\ufeff${toCsv(r.sales, g => NAME[g])}`, 'text/csv')}>Save as a spreadsheet file</button>
        </section>
      )}
      <Slab />
      <p className="px-1.5 pt-4 text-xs leading-relaxed text-mute">
        An estimate for a person living in India, not tax advice. It leaves out surcharge, rebates, losses of earlier years, dividends and an unused basic exemption. Check it with your broker&rsquo;s tax report before you file. Shares you got as a bonus count at a cost of 0; after a split, enter the shares so that the first purchase keeps its date and cost.
      </p>
    </>
  )
}

function SaleRow({ s }: { s: TaxedSale }) {
  const [error, setError] = useState<string | null>(null)
  const kinds = useConfig(c => c.values.tax.kinds)
  const pick = (k: Kind) => void saveSection('tax', { kinds: { ...kinds, [s.instrumentId]: k } }).then(setError)
  const n = s.quantity.toLocaleString('en-IN')
  return (
    <details>
      <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 py-2">
        <span className="min-w-0"><span className="block font-semibold">{company(s.name)}</span><span className="note block">{n} sold {dateOnly(dateMs(s.sold))}. {NAME[s.group]}</span></span>
        <span className={`shrink-0 font-semibold ${s.gainPaise === null ? 'text-mute' : tone(s.gainPaise)}`}>{s.gainPaise === null ? 'Not known' : money(s.gainPaise)}</span>
      </summary>
      <div className="pb-3">
        <Facts items={[
          ['Bought', s.bought ? dateOnly(dateMs(s.bought)) : 'Not known'], ['Account', s.account],
          ['Cost', s.boughtBy ? `₹${price(s.costPaise / 100)}` : 'Not known'], ['Sold for', `₹${price(s.proceedsPaise / 100)}`], ['Charges deducted', `₹${price(s.chargesPaise / 100)}`],
        ]} />
        <div className="mt-3"><p className="label mb-1">Taxed as</p><Segmented label="Taxed as" value={s.kind} onPick={pick} options={KINDS} /></div>
        {error && <p role="status" className="mt-1 text-sm text-down">Not saved: {error}</p>}
      </div>
    </details>
  )
}

function Slab() {
  const slabPct = useConfig(s => s.values.tax.slabPct)
  const form = useDraft({ slabPct }, v => saveSection('tax', v))
  return (
    <section className="card mt-3 space-y-3">
      <p className="note">Gold and foreign funds sold within a year, debt funds and intraday trades are taxed like income, at your own rate.</p>
      <DraftForm form={form}><NumField name="slabPct" value={form.draft.slabPct} onChange={n => form.patch({ slabPct: n })} suffix="%" max={100} /></DraftForm>
    </section>
  )
}

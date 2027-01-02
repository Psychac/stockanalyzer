import { useEffect, useMemo, useState } from 'react'
import { company } from '../../domain/words'
import { FUND_KINDS, groupsOf, type Fund } from '../../domain/funds'
import { useConfig } from '../../stores/config'
import { useMarket } from '../../stores/market'
import { back } from '../../stores/nav'
import { setOrder } from '../../stores/order'
import { openMarketStock } from '../../stores/stocks'
import { Change, Disclaimer, NoData, PageTitle } from '../components/bits'
import { Icon } from '../components/icon'
import { Empty, Skeleton } from '../components/parts'
import { dayLong, pct, perDay, price } from '../format'
import { useFunds } from '../hooks'

export const FUNDS = 'funds'

/** What sets funds that follow the same apart: how much they trade, and what they returned. */
export function FundRow({ f }: { f: Fund }) {
  const thin = useConfig(s => s.values.funds.thinTurnover)
  return (
    <li>
      <button className="row" onClick={() => void openMarketStock(f.id)}>
        <span className="min-w-0 flex-1 py-2">
          <span className="line-clamp-2 text-read font-semibold">{company(f.name)}</span>
          <span className="note block">{f.yearPct === null ? 'Under a year of prices' : `${pct(f.yearPct, 1)} in a year`} · {f.traded < thin ? 'thinly traded, ' : ''}{perDay(f.traded)} a day</span>
        </span>
        <span className="w-[76px] shrink-0 text-right"><span className="block text-read font-semibold">{price(f.price)}</span>{f.changePct !== null && <Change value={f.changePct} />}</span>
      </button>
    </li>
  )
}

/** Every fund of the market data that trades like a share, by what it follows. */
export function FundsPage() {
  const { funds, asOf } = useFunds(true)
  const status = useMarket(s => s.market.status)
  const message = useMarket(s => s.market.message)
  const [pick, setPick] = useState<(typeof FUND_KINDS)[number]['key']>('index')
  const kinds = useMemo(() => FUND_KINDS.map(k => ({ ...k, n: funds.filter(f => (f.follows?.kind ?? 'unknown') === k.key).length })).filter(k => k.n > 0), [funds])
  const kind = kinds.some(k => k.key === pick) ? pick : kinds[0]?.key
  const groups = useMemo(() => (kind ? groupsOf(funds, kind) : []), [funds, kind])
  useEffect(() => { if (groups.length) setOrder('market', groups.flatMap(g => g.funds.map(f => f.id))) }, [groups])
  return (
    <>
      <button className="icon-btn -ml-2.5" aria-label="Back" onClick={() => back('market')}><Icon name="back" /></button>
      <PageTitle title="ETFs">Funds you buy like a share. First decide what you want to own, then take one that trades a lot.{asOf ? ` Prices of ${dayLong(asOf)}.` : ''}</PageTitle>
      {!funds.length ? (
        status === 'error' ? <NoData why={message ?? undefined} /> : status === 'ready' ? <div className="mt-3"><Empty title="No ETFs here">The market data on this device has none.</Empty></div>
          : <><p className="text-quiet">Loading the prices of NSE. The first time this downloads about 6 MB.</p><Skeleton className="mt-3 h-80" /></>
      ) : (
        <>
          <div role="group" aria-label="Kind" className="no-bar -mx-4 mt-3 flex gap-1.5 overflow-x-auto px-4">
            {kinds.map(k => <button key={k.key} className="pill" aria-pressed={k.key === kind} onClick={() => setPick(k.key)}><span>{k.label} {k.n}</span></button>)}
          </div>
          <div className="wide:columns-2 wide:gap-x-3">
            {groups.map(g => (
              <section key={g.name} className="card mt-3 break-inside-avoid">
                <h2 className="card-title">{g.name}</h2>
                <ul>{g.funds.map(f => <FundRow key={f.id} f={f} />)}</ul>
              </section>
            ))}
          </div>
          <p className="note mt-3">What a fund follows is taken from its name, so check it on the fund&rsquo;s own page. Funds that hardly trade are not in the market data.</p>
        </>
      )}
      <Disclaimer />
    </>
  )
}

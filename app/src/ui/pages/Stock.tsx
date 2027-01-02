import { useEffect, useMemo } from 'react'
import { isSynthetic } from '../../providers/registry'
import { useLive } from '../../stores/live'
import { isFundAt, useMarket } from '../../stores/market'
import { setFor, useStocks } from '../../stores/stocks'
import { NoData } from '../components/bits'
import { loadChart } from '../components/loadChart'
import { PageBar, Pages, TOP } from '../components/page'
import { Skeleton } from '../components/parts'
import { CompanyPage } from './Company'
import { FullChart } from './FullChart'
import { FundPage } from './Fund'
import { IndexPage } from './IndexPage'

// Opened on a chart: fetch its code while the prices are being read, not after. If that fails, the panel tries again and says so.
if (/^#\/stock\/.*\/chart$/.test(location.hash)) loadChart().catch(() => undefined)

/** One kind of page for any stock, fund or index, wherever it was opened from. `full`: its full chart. */
export function StockPage({ id, full }: { id: string; full?: boolean }) {
  const status = useLive(s => s.marketStatus)
  const extraStatus = useStocks(s => s.extraStatus)
  // What setFor reads: live prices, newly opened stocks and freshly loaded market data redraw the page.
  const sets = useLive(s => s.sets)
  const extras = useLive(s => s.extras)
  const counts = useMarket(s => s.market.counts)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const set = useMemo(() => setFor(id), [id, sets, extras, counts])
  const mine = extraStatus?.id === id ? extraStatus : null
  const listed = useMarket(s => s.searchIndex) // what isFundAt reads
  const fund = useMemo(() => !!set && !isSynthetic(set.source) && isFundAt(id, set.instrument.name), [id, set, listed]) // eslint-disable-line react-hooks/exhaustive-deps
  const ready = !!set
  // So that it is there when you ask for it.
  useEffect(() => { if (ready) loadChart().catch(() => undefined) }, [ready])

  if (set && full) return <FullChart key={id} set={set} />
  if (set) return <Pages id={id}>{set.instrument.kind === 'index' ? <IndexPage key={id} set={set} /> : fund ? <FundPage key={id} set={set} /> : <CompanyPage key={id} set={set} />}</Pages>
  const loading = status === 'loading' || mine?.state === 'loading'
  return (
    <>
      <section className={`${TOP} pb-5`}>
        <PageBar id={id} name={id.slice(4)} />
        {loading && <div className="px-5"><p className="text-quiet">Loading its prices. The first stock from an exchange downloads them all once, about 6 MB.</p><Skeleton className="mt-3 h-80" /></div>}
      </section>
      {!loading && <NoData why={mine?.message} />}
    </>
  )
}

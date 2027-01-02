import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { init } from '../stores/app'
import { go, useNav, type Route } from '../stores/nav'
import { useStocks } from '../stores/stocks'
import { useLive } from '../stores/live'
import { DataLine, FeedBanner } from './components/bits'
import { Icon, type IconName } from './components/icon'
import { SearchBox } from './components/SearchBox'
import { useWatchRows, useWide } from './hooks'
import { BacktestPage } from './pages/Backtest'
import { FUNDS, FundsPage } from './pages/Funds'
import { JournalPage } from './pages/Journal'
import { MarketsPage } from './pages/Markets'
import { MetalsPage } from './pages/Metals'
import { MorePage } from './pages/More'
import { PortfolioPage } from './pages/Portfolio'
import { StockPage } from './pages/Stock'
import { SwingPage } from './pages/Swing'

const NAV: { route: Route & IconName; label: string }[] = [{ route: 'markets', label: 'Markets' }, { route: 'portfolio', label: 'Portfolio' }, { route: 'swing', label: 'Swing' }, { route: 'more', label: 'More' }]

/** Coming back lands where you left off; anywhere new starts at the top. */
function useScroll(page: string, depth: number) {
  const seen = useRef({ page, depth, at: new Map<string, number>() })
  useEffect(() => {
    const save = () => { seen.current.at.set(seen.current.page, window.scrollY) }
    window.addEventListener('scroll', save, { passive: true })
    return () => window.removeEventListener('scroll', save)
  }, [])
  useLayoutEffect(() => {
    const s = seen.current
    const top = depth < s.depth ? s.at.get(page) ?? 0 : 0
    s.page = page
    s.depth = depth
    window.scrollTo(0, top)
  }, [page, depth])
}

export function App() {
  const { route, sub, depth } = useNav()
  const wide = useWide()
  const [searching, setSearching] = useState(false)
  useEffect(() => { void init() }, [])
  useScroll(`${route}/${sub ?? ''}`, depth)

  const stock = route === 'stock' && sub
  const tab = route === 'stock' ? 'markets' : route
  const page = route === 'portfolio' ? (sub === 'metals' ? <MetalsPage /> : <PortfolioPage />) : route === 'swing' ? (sub === 'journal' ? <JournalPage /> : sub === 'test' ? <BacktestPage /> : <SwingPage />) : route === 'more' ? <MorePage sub={sub} /> : route === 'markets' && sub === FUNDS ? <FundsPage /> : wide ? <SideBySide id={sub} /> : stock ? <StockPage id={stock} /> : <MarketsPage />

  if (wide) {
    return (
      <div className="mx-auto max-w-[1480px] px-6">
        <header className="flex items-center gap-1.5 py-2.5">
          <span className="mr-4 flex items-center gap-2 text-say font-semibold"><img src="icon.svg" alt="" className="size-7 rounded-xl" />Advofin</span>
          <nav aria-label="Main" className="flex gap-1">
            {NAV.map(n => <button key={n.route} aria-current={tab === n.route ? 'page' : undefined} onClick={() => go(n.route)} className={`min-h-11 px-3 text-small ${tab === n.route ? 'font-semibold' : 'text-quiet'}`}><span className={`border-b-2 py-1 ${tab === n.route ? 'border-ink' : 'border-transparent'}`}>{n.label}</span></button>)}
          </nav>
          <span className="ml-auto pr-3"><DataLine /></span>
          <div className="w-80 xl:w-[420px]"><SearchBox /></div>
        </header>
        <main className="pt-2 pb-8"><FeedBanner /><Fragment key={tab}>{page}</Fragment></main>
      </div>
    )
  }
  return (
    <div className="flex min-h-full flex-col">
      {searching ? <div className="px-5 pt-2"><SearchBox autoFocus onDone={() => setSearching(false)} /></div> : !stock && !((route === 'markets' || route === 'more' || route === 'swing' || route === 'portfolio') && sub) && (
        <header className="flex min-h-12 items-center justify-between gap-2 pt-2 pr-2 pl-5"><DataLine /><button className="icon-btn" aria-label="Search stocks" onClick={() => setSearching(true)}><Icon name="search" /></button></header>
      )}
      <main className={`flex-1 px-5 pt-2 pb-28 ${searching ? 'hidden' : ''}`}><FeedBanner /><Fragment key={`${route}/${sub ?? ''}`}>{page}</Fragment></main>
      <nav aria-label="Main" className="safe-b fixed inset-x-0 bottom-0 z-30 flex border-t border-line bg-page px-2 pt-1">
        {NAV.map(n => (
          <button key={n.route} aria-current={tab === n.route ? 'page' : undefined} onClick={() => { setSearching(false); go(n.route) }} className={`flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-small ${tab === n.route ? 'font-semibold' : 'text-quiet'}`}>
            <Icon name={n.route} />{n.label}
          </button>
        ))}
      </nav>
    </div>
  )
}

/** Desktop: the list keeps its place on the left while the stock on the right changes. */
function SideBySide({ id }: { id: string | null }) {
  const opened = useStocks(s => s.chartSymbol)
  const ready = useLive(s => s.marketStatus === 'ready')
  const first = useWatchRows().find(r => r.set)?.item.instrumentId
  const shown = id ?? opened ?? first
  return (
    <div className="grid grid-cols-[370px_1fr] items-start gap-6">
      <div className="no-bar sticky top-0 max-h-dvh overflow-y-auto pb-6"><MarketsPage /></div>
      <div className="min-w-0">{shown ? <StockPage id={shown} /> : ready && <p className="grid h-96 place-items-center text-quiet">Choose a stock or an index to see it here.</p>}</div>
    </div>
  )
}

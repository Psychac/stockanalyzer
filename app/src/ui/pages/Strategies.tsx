import { STRATEGIES } from '../../domain/trade'
import { testOf, testedWords } from '../../domain/words'
import { useJournal } from '../../stores/journal'
import { go } from '../../stores/nav'
import { Disclaimer } from '../components/bits'
import { Row } from '../components/parts'
import { tone } from '../format'
import { tradesLine } from './Trades'

const signed = (n: number) => `${n < 0 ? '−' : '+'}${Math.abs(n).toFixed(1)}`

/** Ways of buying and selling by rule, and whether they deserve your money. */
export function StrategiesPage() {
  const trades = useJournal(s => s.trades)
  return (
    <>
      <h1 className="text-say font-semibold text-balance">{testedWords(STRATEGIES) || 'Every strategy made money on past prices.'}</h1>
      <section className="card mt-3">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3"><h2 className="card-title">On past prices</h2><span className="text-small text-quiet">points a year against Nifty 500</span></div>
        {STRATEGIES.map(s => {
          const t = testOf(s)
          const ahead = t && t.yearPct - t.indexPct
          return <Row key={s.id} name={s.kind} second={t ? `${signed(t.yearPct)}% a year, the index ${signed(t.indexPct)}%` : 'Not tested yet'} value={ahead ? signed(ahead) : undefined} tone={ahead ? tone(ahead) : ''} onClick={() => go('strategies', 'test')} />
        })}
      </section>
      <section className="mt-3" aria-label="Try them">
        <Row leads name="Test the strategies" second="With your own rules, charges and limits" onClick={() => go('strategies', 'test')} />
        <Row leads name="Trades on paper" second={tradesLine(trades, 'paper') ?? 'Try a plan without money'} onClick={() => go('strategies', 'paper')} />
      </section>
      <Disclaimer test />
    </>
  )
}

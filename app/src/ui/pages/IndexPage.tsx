import { useEffect, useMemo } from 'react'
import { thin } from '../../domain/gap'
import { sma } from '../../domain/indicators/sma'
import { averageWords } from '../../domain/page'
import { istDate } from '../../domain/time'
import type { CandleSet } from '../../domain/types'
import { indexStats, isGauge } from '../../indices'
import { useLive } from '../../stores/live'
import { useMarket } from '../../stores/market'
import { loadYears, useYears, yearsKey } from '../../stores/older'
import { Disclaimer, Facts } from '../components/bits'
import { FollowButton, Notes } from '../components/Notes'
import { Actions, ChartChoice, PageBar, PagePrice, Part, Sentence, TOP } from '../components/page'
import { Gap } from '../components/parts'
import { dateMs, dateOnly, dayLong, pct, price, timeOnly } from '../format'
import { useLiveSince } from '../hooks'

/** The yardstick of an index is its own long average: what most follow it by. */
const AVERAGE = 200
/** Sessions drawn: a year. */
const YEAR = 250
const ON_CHART = 260
const NONE: string[] = []

/** An index cannot be bought, so there is nothing to do here: where it stands, against its own average. */
export function IndexPage({ set }: { set: CandleSet }) {
  const { id, symbol } = set.instrument
  const level = useLive(s => s.indexLevels.find(l => l.id === id))
  const since = useLiveSince()
  const date = useMarket(s => s.publishedDate)
  // The published year alone has an average only for its last weeks.
  const years = useYears(s => s.all.find(y => y.key === yearsKey(NONE, id, date)))
  const gauge = isGauge(id)
  useEffect(() => { if (!gauge && date) void loadYears(NONE, id) }, [id, gauge, date])
  const all = years?.state === 'ready' && years.index.length > set.candles.length ? years.index : set.candles
  const stats = useMemo(() => indexStats(set.candles), [set])
  const last = set.candles[set.candles.length - 1]
  const now = level?.ltp ?? last.c, change = level?.prevClose ? (level.ltp / level.prevClose - 1) * 100 : stats?.changePct ?? null
  const shown = useMemo(() => {
    if (gauge) return null
    const closes = all.map(c => c.c), average = sma(closes, AVERAGE)
    const from = Math.max(average.findIndex(a => a !== null), all.length - YEAR)
    if (average.at(-1) === null || all.length - from < 2) return null
    const at = thin(Array.from({ length: all.length - from }, (_, i) => from + i), ON_CHART)
    return { days: at.map(i => istDate(all[i].t)), you: at.map(i => closes[i]), than: at.map(i => average[i]!) }
  }, [all, gauge])
  const average = shown?.than.at(-1)
  const points = (n: number) => Math.round(n).toLocaleString('en-IN')
  const sentence = gauge ? 'It rises when people expect big moves, up or down.' : average ? averageWords(now, average, AVERAGE) : `Too few days of prices for its ${AVERAGE}-day average.`
  return (
    <>
      <section className={TOP}>
        <PageBar id={id} name={symbol} />
        <PagePrice value={price(now)} change={change} when={level?.live ? `${since ? 'Live' : 'Last level'}, ${timeOnly(level.at)}` : `Close of ${dayLong(last.t)}`} />
        <Sentence>{sentence}</Sentence>
        {shown && <Gap values={shown.you} yardstick={shown.than} label={sentence} you={{ name: symbol, value: points(shown.you.at(-1)!) }} than={{ name: `${AVERAGE}-day average`, value: points(average!) }}
          on={n => ({ day: dateOnly(dateMs(shown.days[n])), you: points(shown.you[n]), than: points(shown.than[n]) })} />}
        <ChartChoice id={id} kind="index" views={shown ? [{ key: 'index', label: 'Average' }] : []} />
      </section>
      {stats && (
        <div className="wide:grid wide:grid-cols-2 wide:items-start wide:gap-x-8">
          <Part title="Returns"><Facts items={stats.returns.map(r => [r.label, r.pct === null ? 'Not enough history' : pct(r.pct)] as const)} /></Part>
          <Part title="Range and trend">
            <Facts items={[
              [`High, ${Math.min(252, stats.bars)} days`, price(stats.high)], ['Low', price(stats.low)], ['From the high', pct(stats.fromHighPct)], ['Previous close', price(stats.prev)],
              ...([['50-day average', stats.sma50], ['200-day average', stats.sma200]] as const).map(([k, v]) => [k, v === null ? 'Not enough history' : `${price(v)}, ${stats.last > v ? 'above' : 'below'}`] as const),
            ]} />
            <p className="note mt-3">An index cannot be bought directly, so there is no trade plan. Levels are points, not rupees.</p>
          </Part>
        </div>
      )}
      <Notes id={id} />
      <Disclaimer />
      <Actions><FollowButton id={id} /></Actions>
    </>
  )
}

import { istDate } from './time.js'
import type { CandleSet, PriceEvent } from './types.js'

/** A split, bonus or the like on a chart: the bar it falls in, and a word for the mark. */
export interface EventMark { at: number; label: string; event: PriceEvent }

/** Those with prices before them, on daily or longer bars. A longer bar carries the events of all its days. */
export function eventMarks({ candles, events }: CandleSet): EventMark[] {
  return (events ?? []).flatMap(event => {
    if (!candles.length || istDate(candles[0].t) >= event.date) return []
    return [{ at: candles.findLastIndex(c => istDate(c.t) <= event.date), label: event.what?.split(/[\s,]/)[0] ?? 'Adjusted', event }]
  })
}

/** What happened on `day`. Without a name, only the exchange's previous close told of it. */
export const eventWords = (e: PriceEvent, day: string) => (e.what ? `${e.what} on ${day}.` : `The exchange changed the price by ${+((e.factor - 1) * 100).toFixed(1)}% on ${day}; the reason is not known.`)

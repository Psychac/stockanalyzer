import { eventWords } from '../../domain/events'
import { company } from '../../domain/words'
import { openMarketStock } from '../../stores/stocks'
import { dateMs, dateOnly } from '../format'
import { useSplitsDue } from '../hooks'
import type { Kind } from './kind'

/** A holding or trade that does not follow a split or bonus yet. */
export const useSplits: Kind = () => useSplitsDue().map(({ id, name, due }) => {
  const open = () => void openMarketStock(id)
  return {
    id: `split:${id}`, open, title: `Check your ${company(name)} shares`, why: 'Their number may have changed',
    more: `${eventWords(due.event, dateOnly(dateMs(due.event.date)))} Until you answer, its value and gain are wrong.`,
    actions: [{ label: 'Look at it', run: open }],
  }
})

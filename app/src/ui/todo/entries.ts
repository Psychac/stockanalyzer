import { exact } from '../../domain/buying'
import { company, say } from '../../domain/words'
import { isSynthetic } from '../../providers/registry'
import { openStock } from '../../stores/stocks'
import { useWatchRows } from '../hooks'
import type { Kind } from './kind'

/** An entry your rules allow, open now on a stock you follow. Never from demo prices: everything else here is real. */
export const useEntries: Kind = () => useWatchRows().flatMap(({ item, set, plan, needsYou }) => {
  if (!needsYou || !set || !plan || isSynthetic(set.source)) return []
  const open = () => openStock(item.instrumentId)
  return [{
    id: `entry:${item.instrumentId}`, open, title: `Look at ${company(set.instrument.name)}`, why: `${plan.kind} entry is open`,
    more: `${plan.kind} entry is open. Buy ${plan.high ? `for up to ${exact(plan.high)}` : `near ${say(plan.entry)}`}, get out below ${say(plan.stop)}.${plan.provisional ? ' Not final until today\u2019s close.' : ''}`,
    actions: [{ label: 'Look at the plan', run: open }],
  }]
})

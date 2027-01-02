import { useMarket } from '../../stores/market'
import { go } from '../../stores/nav'
import { useMetals } from '../hooks'
import { metalsLine } from '../pages/Metals'
import type { Kind } from './kind'

/** What is left to buy this week. Their part of your holdings needs prices, so it waits for those. */
export const useWeekly: Kind = () => {
  const loading = useMarket(s => s.market.status === 'loading')
  const plans = useMetals()
  if (loading || !plans?.some(p => p.week && p.week.leftPaise > 0)) return []
  const open = () => go('mine', 'metals')
  return [{ id: 'metals', open, title: 'Buy gold and silver', why: metalsLine(plans), more: `${metalsLine(plans)}, to keep them the part of your holdings you want.`, actions: [{ label: 'See the amounts', run: open }] }]
}

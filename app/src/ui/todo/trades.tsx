import { company, say } from '../../domain/words'
import { openMarketStock } from '../../stores/stocks'
import { ExitSheet } from '../components/TradeSheet'
import { dayLong } from '../format'
import { useTradeAlerts } from '../hooks'
import type { Kind } from './kind'

/** An open trade whose price calls for something. Real money before paper, as useTradeAlerts sorts them. */
const at = (kind: 'stop' | 'target'): Kind => function useAt() {
  return useTradeAlerts().filter(a => a.kind === kind).map(({ t, last, at: when }) => {
    const look = () => void openMarketStock(t.instrumentId)
    const on = t.account === 'paper' ? ' on paper' : ''
    return {
      id: `${kind}:${t.id}`, open: look, stop: kind === 'stop',
      title: kind === 'stop' ? `Sell ${company(t.name)}${on}` : `${company(t.name)} reached a target${on}`,
      why: kind === 'stop' ? 'At or below your stop' : 'Your plan may say to sell some',
      more: kind === 'stop' ? `It was at ${say(last)} on ${dayLong(when)}. Your stop is ${say(t.stopPaise / 100)}, and your plan says to sell.` : `It was at ${say(last)} on ${dayLong(when)}, at or above your next target.`,
      actions: [{ label: 'Look first', run: look }, { label: 'I sold it', sheet: close => <ExitSheet trade={t} onClose={close} /> }],
    }
  })
}
export const useStops = at('stop')
export const useTargets = at('target')

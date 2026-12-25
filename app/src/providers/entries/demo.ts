import { demoProvider } from '../demo'
import type { ProviderEntry } from '../entry'

const entry: ProviderEntry<null> = {
  id: 'demo', order: 30, label: 'Demo', short: 'Demo', pollMs: 60_000, synthetic: true,
  create: () => demoProvider,
  about: {
    title: 'Synthetic demo stocks.',
    text: 'Their prices are generated so the app can be explored with no setup. For real data, switch to End-of-day or connect a broker. Search always finds real stocks.',
  },
}
export default entry

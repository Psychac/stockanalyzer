import type { ProviderEntry } from '../entry'
import { completeLoginFromUrl } from '../fyers/auth'
import { FyersClient } from '../fyers/client'
import { FyersProvider } from '../fyers/provider'
import type { FyersSession } from '../fyers/types'

const entry: ProviderEntry<FyersSession> = {
  id: 'fyers', order: 10, label: 'FYERS', short: 'FYERS',
  pollMs: 60_000, // quotes cost API calls, so poll gently
  create: s => new FyersProvider(new FyersClient(() => ({ appId: s.appId, accessToken: s.accessToken }))),
  login: {
    complete: async () => {
      const done = await completeLoginFromUrl()
      return done && { fields: { ...done.credentials }, session: done.session }
    },
  },
  panel: () => import('../../ui/components/FyersPanel'),
}
export default entry

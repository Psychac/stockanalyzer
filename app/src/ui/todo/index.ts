import { usePrices } from '../hooks'
import { useAccounts } from './accounts'
import { useEntries } from './entries'
import type { Kind, Waiting } from './kind'
import { useWeekly } from './metals'
import { useSplits } from './splits'
import { useStops, useTargets } from './trades'

/** The most urgent first. The reasons for this order are in docs/design/yardstick.md, section 5. */
const KINDS: Kind[] = [useStops, useSplits, useEntries, useTargets, useWeekly, useAccounts]

/** Everything that waits for you, the most urgent first. */
export function useTodos(): Waiting[] {
  usePrices()
  // The list never changes while the app runs, so the hooks always come in the same order.
  // eslint-disable-next-line react-hooks/rules-of-hooks
  return KINDS.flatMap(useKind => useKind())
}

import { useState } from 'react'
import { PROVIDERS } from '../../providers/registry'
import type { ProviderEntry } from '../../providers/entry'
import { EntrySheet } from './EntrySheet'
import { ImportSheet } from './ImportSheet'
import { Row } from './parts'
import { PasteSheet } from './PasteSheet'
import { Sheet } from './Sheet'

/** What is being added: the choice, one by hand (for an account, when that is known), a pasted list, or from a broker. */
export type Adding = 'choose' | 'paste' | { account?: string } | { from: ProviderEntry }

/** The ways to add what you own, the one that asks least of you first. */
export const AddWays = ({ onPick }: { onPick: (a: Adding) => void }) => (
  <ul>
    {PROVIDERS.list.filter(p => p.holdings).map(p => <li key={p.id}><Row leads name={`Import from ${p.holdings!.account}`} second="All at once, with dates" onClick={() => onPick({ from: p })} /></li>)}
    <li><Row leads name="Paste a list" second="From a spreadsheet or another app" onClick={() => onPick('paste')} /></li>
    <li><Row leads name="Type one in" second="Name, shares, price, day" onClick={() => onPick({})} /></li>
  </ul>
)

export function useAdding(): { add: (a: Adding) => void; sheet: React.ReactNode } {
  const [adding, add] = useState<Adding | null>(null)
  const close = () => add(null)
  const sheet = !adding ? null : adding === 'choose' ? <Sheet title="Add something you own" onClose={close}><div className="pb-3"><AddWays onPick={add} /></div></Sheet>
    : adding === 'paste' ? <PasteSheet onClose={close} /> : 'from' in adding ? <ImportSheet from={adding.from} onClose={close} /> : <EntrySheet account={adding.account} onClose={close} />
  return { add, sheet }
}

import { useId, type ChangeEvent } from 'react'
import { useHoldings } from '../../stores/holdings'

const BROKERS = ['Groww', 'ICICI Direct']

/** Where the shares are kept: an account you have already, or a new one. */
export function AccountField(p: { value: string; onChange: (e: ChangeEvent<HTMLInputElement>) => void }) {
  const uid = useId()
  const entries = useHoldings(s => s.entries)
  return (
    <>
      <label className="block"><span className="label">Account</span><input className="field mt-1" list={uid} maxLength={40} required placeholder="Such as Groww" autoComplete="off" {...p} /></label>
      <datalist id={uid}>{[...new Set([...entries.map(e => e.account), ...BROKERS])].map(a => <option key={a} value={a} />)}</datalist>
    </>
  )
}

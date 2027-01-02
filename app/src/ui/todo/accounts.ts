import { useConfig } from '../../stores/config'
import { confirmAccount } from '../../stores/holdings'
import { go } from '../../stores/nav'
import { reportProblem } from '../../stores/problems'
import { dateOnly } from '../format'
import { useKept } from '../hooks'
import type { Kind } from './kind'

/** Where Mine asks about the accounts you keep by hand. */
export const STILL_RIGHT = 'still-right'
/** An account kept by hand that was not updated for some time. */
export const useAccounts: Kind = () => {
  const after = useConfig(s => s.values.portfolio.staleDays)
  return useKept().filter(k => k.byHand && k.days >= after).map(k => {
    const open = () => { go('mine'); requestAnimationFrame(() => document.getElementById(STILL_RIGHT)?.scrollIntoView({ block: 'center' })) }
    return {
      id: `account:${k.account}`, open, title: `Is ${k.account} still right?`, why: `Last updated ${k.days} day${k.days === 1 ? '' : 's'} ago`,
      more: `You last updated it on ${dateOnly(k.at)}. Did you buy or sell anything there since?`,
      actions: [{ label: 'Nothing changed', run: () => void confirmAccount(k.account).catch((e: unknown) => reportProblem('Your accounts', e)) }, { label: 'Add changes', run: open }],
    }
  })
}

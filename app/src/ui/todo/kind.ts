import type { ReactNode } from 'react'
import type { Todo } from '../../domain/todo'

export interface Action {
  label: string
  /** Done at once, or a screen to go to. */
  run?: () => void
  /** A form that comes over the page. */
  sheet?: (close: () => void) => ReactNode
}
export interface Waiting extends Todo {
  /** The screen where it is decided. */
  open: () => void
  /** The dark button first. The first must be there. */
  actions: [Action, ...Action[]]
}
/** One kind of thing that can need you. To add one: a file like these, and a line in index.ts, where the order is the urgency. */
export type Kind = /** A hook. */ () => Waiting[]

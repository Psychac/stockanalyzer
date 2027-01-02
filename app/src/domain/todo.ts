/** Something that waits for you. The kinds are in src/ui/todo. */
export interface Todo {
  /** One for each thing, the same as long as it waits. */
  id: string
  /** What to do, as an order: "Sell Larsen & Toubro". */
  title: string
  /** Why, in a few words, for the bar and the closed rows. */
  why: string
  /** The same with its figures, shown when it is the first. */
  more: string
  /** Only for a stop that was hit. */
  stop?: boolean
}

/** What the bar says: the first thing, and how many wait behind it. Null when nothing is due. */
export function barOf(todos: Todo[]): { title: string; second: string; stop: boolean } | null {
  const [first] = todos
  if (!first) return null
  const rest = todos.length - 1
  return { title: first.title, second: `${first.why}${rest ? `. ${rest} more to do` : ''}`, stop: !!first.stop }
}
export const todoTitle = (n: number) => `${n} thing${n === 1 ? '' : 's'} to do`

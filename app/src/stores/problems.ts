import { create } from 'zustand'

/**
 * Background loads that failed. Nothing on screen depends on them, so they do not interrupt, but they are listed under Settings, Data and jobs
 * instead of being swallowed. One entry per kind of load; a later success clears it.
 */
export const useProblems = create<{ problems: Record<string, string> }>(() => ({ problems: {} }))

export const errText = (e: unknown) => (e instanceof Error ? e.message : String(e))

export function reportProblem(what: string, error: unknown) {
  useProblems.setState(s => ({ problems: { ...s.problems, [what]: errText(error) } }))
}
export function clearProblem(what: string) {
  if (!(what in useProblems.getState().problems)) return
  useProblems.setState(s => ({ problems: Object.fromEntries(Object.entries(s.problems).filter(([k]) => k !== what)) }))
}

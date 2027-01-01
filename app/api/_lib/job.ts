import type { z } from 'zod'
import type { Config } from '../../src/config/schema.js'
import entries from './jobs/index.js'
import { registry, type Entry } from './registry.js'

/** `schedule`: the nightly run. `manual`: Run now. `app`: someone opened the app while the data was behind. */
export type Trigger = 'schedule' | 'manual' | 'app'

export interface JobContext {
  config: Config
  trigger: Trigger
  /** This call goes on with a run that ran out of time, so do not start over. */
  resumed: boolean
  /** The config version in use, or null for the built-in one. */
  version: number | null
  /** What this run gave as `output` in its last call, when it goes on. */
  before?: unknown
  /** Stop starting new work after this long and return `more`. */
  budgetMs: number
  /** Say how far it is. Cheap to call often: only some of it is saved. */
  progress(text: string): void
}

/** How a source did in one run. A source that had nothing to give yet is left out. */
export interface SourceReport {
  id: string
  /** The newest day it gave. Left out when it gave nothing usable. */
  day?: string
  /** What went wrong, in whole or in part. */
  error?: string
}

export interface JobResult {
  /** `more`: out of time with work left. The next call goes on from what was already stored. */
  state: 'done' | 'more' | 'failed'
  /** One sentence for the person reading the run history. For `failed`, the reason. */
  summary: string
  /** Things that went wrong without stopping it. */
  warnings?: string[]
  sources?: SourceReport[]
  /** Something to keep, as JSON: it is private, and the app reads the latest finished one with `?output=<job>`. With `more`, what there is so far. */
  output?: unknown
}

/** Work that runs without anyone waiting for it. Each file in `jobs/` default-exports one. A job must be safe to run twice. */
export interface Job<P = Record<string, unknown>> extends Entry {
  label: string
  about: string
  /** Checks the parameters. `{}` must be valid: it is what the nightly run uses. */
  params: z.ZodType<P>
  /**
   * The ways to run it by hand, shown as buttons. `confirm` is asked first. `date` asks for a day, at most `daysBack` ago, and
   * passes it as the parameter named `param`.
   */
  actions: { label: string; params: P; confirm?: string; date?: { param: keyof P & string; daysBack: number; about: string } }[]
  /** Say no to a run by hand, for example because the same one just finished. */
  refuse?(params: P): Promise<{ why: string; retryAfterMs: number } | null>
  run(params: P, ctx: JobContext): Promise<JobResult>
}

export const JOBS = registry<Job>('job', entries as unknown as Job[])

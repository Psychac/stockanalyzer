import { MOOD_LABEL, moodAdvice, moodLevels, moodWords, waitingWords } from '../../domain/regime'
import { staleNote } from '../../market/freshness'
import { useConfig } from '../../stores/config'
import { useCurrentEntry } from '../../stores/connection'
import { dayLong, dayMonth, daysAgo } from '../format'
import { useRegime } from '../hooks'
import { Facts } from './bits'

/** The market mood, what it means for new trades, and the figures behind it. */
export function MoodCard() {
  const demo = !!useCurrentEntry()?.synthetic
  const cfg = useConfig(s => s.values.regime)
  const { regime: r, name } = useRegime(demo)
  if (!r) {
    return (
      <section className="card mt-3" aria-label="Market mood">
        <h2 className="card-title">Market mood not known</h2>
        <p className="mt-1 text-mute">It needs more than {cfg.slowDays} days of {name}. Until then, trade plans do not take it into account.</p>
      </section>
    )
  }
  const waiting = waitingWords(r, cfg)
  const levels = moodLevels(r)
  const stale = demo ? null : staleNote(daysAgo(Math.round((Date.now() - r.asOf) / 86_400_000)))
  return (
    <section className="card mt-3" aria-label="Market mood">
      <div className="flex items-baseline justify-between gap-3"><h2 className="card-title">{MOOD_LABEL[r.mood]}</h2><span className="shrink-0 text-[13px] text-mute">since {r.sinceStart && 'at least '}{dayMonth(r.since)}</span></div>
      <p className="mt-1">{moodAdvice(r.mood, cfg)}</p>
      {waiting && <p className="mt-2 rounded-xl bg-hint p-3 text-sm">{waiting}</p>}
      {stale && <p className="mt-2 text-sm text-warn">From the close of {dayLong(r.asOf)}, which is old.</p>}
      <p className="note mt-2">{moodWords(r, name, cfg)}</p>
      <details>
        <summary className="btn-text list-none">How it is worked out</summary>
        <Facts items={[[`Close of ${dayLong(r.asOf)}`, levels.close], [`${cfg.fastDays}-day average`, levels.fast], [`${cfg.slowDays}-day average`, levels.slow]]} />
        <p className="note mt-3">Below the {cfg.slowDays}-day average is Risk-off. Risk-on needs the {cfg.fastDays}-day average above the {cfg.slowDays}-day one, and not lower than {cfg.turnSessions} sessions ago. Anything else is Caution. The mood changes only after {cfg.holdSessions} sessions in a row.</p>
      </details>
    </section>
  )
}

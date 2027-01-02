# 4. Scanner and strategies

Source: `src/domain/scanner.ts`, `trade.ts`, and the registry folders `indicators/` (fields and chart studies) and `scanners/` (presets). All deterministic and independent of React and providers.

## 4.1 Scanner config

Zod-validated (`scannerSchema`), stored as JSON, importable and exportable.

| Field | Meaning |
|---|---|
| `id` | `preset:<name>` for built-ins, `user:<uid>` for user scanners |
| `name`, `description` | Free text; name required |
| `timeframe` | `1D` or `15m`. Only `1D` can run today. |
| `universe` | `minPrice`, `maxPrice`, `minAvgTradedValueCr` (20-bar average, Rs crore), `sectors[]`; each nullable or empty to disable |
| `root` | Group tree (below) |
| `ranking` | Weights `trend`, `relStrength`, `volume`, `momentum` |
| `version` | Integer from 1. Editing a user scanner increments it; results record the version they ran. |
| `requires` | `intraday`, `fundamentals` or null. A non-null value blocks running and shows why. |

## 4.2 Rule tree

A **group** is `ALL` or `ANY` over children, each a rule or a nested group; any node can be disabled (ignored). An empty group passes. A **rule** is `left operator right` where the left is always a field and the right is a field or a number.

**Operators**: is above, is at least, is below, is at most, crosses above, crosses below, is within % of (needs a tolerance and a field on the right).

Evaluation is on the **latest bar**. Crossing compares the previous bar too. If any input is unavailable (not enough history) the rule is `missing` and **does not pass**; the result carries a warning.

**Typed validation** (`validateRule`) blocks saving when: a field is unknown; a parameter is out of range; the left is a number; two fields have different units (price vs volume vs percent vs oscillator vs ratio vs money vs MACD); an intraday-only field is used on `1D`; `withinPct` lacks a tolerance or a field on the right.

## 4.3 Fields (25)

| Group | Fields (parameters) |
|---|---|
| Price and volume | close, open, high, low, volume, traded value, avg traded value (period 20; sessions without a trade count as zero), delivery % and its average (20) for NSE stocks, % change over N bars (1), gap % vs prior close, relative volume (20) |
| Trend | SMA (50), EMA (20), VWAP (session; intraday only), Supertrend (10, 3) |
| Momentum | RSI (14), MACD line, MACD signal, MACD histogram (12, 26, 9) |
| Volatility | ATR (14), ATR % of close (14), Bollinger upper and lower band (20, 2 deviations) |
| Lookback | highest high of prior N bars (20), lowest low of prior N bars (20), prior close |
| Relative | return vs benchmark in percentage points (63) |

Series are memoised per field and parameters within one evaluation. Indicators: SMA, EMA, RSI, MACD (12, 26, 9), ATR, VWAP, Bollinger bands, Supertrend (10, 3), relative volume, prior-window highest and lowest, percent return.

## 4.4 Built-in presets (all `1D`, version 1)

| Preset | Logic (all conditions unless noted) | Min price / min avg traded value |
|---|---|---|
| Breakout hunter | close above 20-day prior high; rel. volume at least 1.5; close above SMA50; SMA50 above SMA200 | Rs 50 / Rs 5 Cr |
| Trend pullback | SMA50 above SMA200; close above SMA50; close within 2.5% of EMA20; (RSI crosses above 40 **or** MACD histogram above 0); RSI below 65 | Rs 50 / Rs 5 Cr |
| Momentum leaders | return vs benchmark at least 8 pp over 63 bars; close above SMA50; RSI at least 55; MACD histogram above 0; rel. volume at least 0.8 | Rs 50 / Rs 5 Cr |
| Reversal candidates | close below SMA50; RSI crosses above 35; close above prior close; rel. volume at least 1.1 | Rs 50 / Rs 5 Cr |
| Positional trend | close above SMA50; SMA50 above SMA200; EMA20 above SMA50; rel. strength at least 0; ATR % at most 3.5 | Rs 50 / Rs 10 Cr |
| Intraday VWAP momentum | **Blocked** (`15m`, needs intraday): close above VWAP; rel. volume at least 1.3; RSI at least 55 | |
| Quality at a reasonable price | **Blocked** (needs fundamentals); empty rule tree | |

Presets keep stable ids and are never edited. **Change a copy** deep-copies a preset or user scanner into `user:<uid>` with fresh node ids and version 1. A blank scanner starts with one default rule (`close above SMA50`) and equal ranking weights.

## 4.5 Universe filters and results

Filters run before rules; the first that fails sets `excludedBy` (price below or above, sector not selected, or liquidity below minimum or unknown). A stock with fewer than 2 bars is skipped. Each `ScanResult` holds symbol, name, sector, close, day change, `matched`, `excludedBy`, `score`, `factors`, the evaluated `tree`, `warnings`, `asOf`. Warnings: missing history, latest candle still forming, no benchmark.

Funds that trade like shares (ETFs) are never in a scan or a backtest: the setups are meant for companies. They are known by their ISIN, which starts with INF, or by a name or symbol with ETF or BEES when there is none. The scan says how many it left out.

Stocks under surveillance (ASM, GSM, ESM), and those whose status is not known, are left out unless the scanner or the settings include them; the scan says how many, and the day of the list. When no list can be read at all, nothing is left out for it and the scan says so.

Results sort matched first, then score descending. A `ScanRun` records scanner id, name and version, time, universe label, universe size, data source, and `matchesOnly`. The lazy runner processes 120 stocks per chunk, reports progress, supports cancellation (not yet wired to a UI control), and keeps non-matches only for small universes.

## 4.6 Ranking (setup-quality score, 0 to 100, **not a probability**)

Four factors, each 0 to 100 with a one-line explanation, combined by the scanner's weights. Factors without data (and zero-weight factors) are excluded from the weighted mean; if none are usable the score is null.

| Factor | Computation |
|---|---|
| Trend alignment | Points: close above SMA50 (25), SMA50 above SMA200 (25), close above SMA200 (15), SMA20 above SMA50 (20), SMA50 rising vs 10 bars ago (15). Needs 200 bars. |
| Relative strength | Return vs benchmark over 63 bars, scaled so -10 pp maps to 0 and +30 pp to 100. Needs a benchmark. |
| Volume confirmation | Relative volume (20), scaled so 0.5x maps to 0 and 3x to 100. |
| Momentum | 60% from RSI(14) scaled 40 to 70, plus 40% if the MACD histogram is positive. |

The benchmark is aligned to the stock's own bar dates, carrying the last value across gaps.

## 4.7 Strategies and trade plans

Two strategies, both `1D`, version 1, minimum 210 bars (otherwise state `data_insufficient`). `evaluate` returns a `TradePlan`.

**Signal states**: `watching`, `setup_forming`, `entry_eligible`, `missed_entry`, `data_insufficient`. These are **snapshots** of the latest bar; no state is persisted and target-hit, stop-hit and expired are not tracked.

| | Swing breakout | Trend pullback |
|---|---|---|
| Idea | Close above prior 20-day high on volume inside an uptrend | Uptrend, pullback to EMA20, bullish bar |
| Holding / validity | 5 to 20 trading days / 3 bars | 3 to 10 trading days / 2 bars |
| Entry zone | Broken level to level + 1 ATR | Between close and EMA20 (to EMA20 x 1.025; x 1.01 in version 1) |
| Stop | Level minus 1 ATR | Lowest low of the last 5 bars minus 0.25 ATR |
| Eligible when | Uptrend (close above SMA50 above SMA200), close above level, relative volume at least 1.5, not more than 1 ATR above level | SMA50 above SMA200 and close above SMA50, within 2.5% of EMA20, close above open and prior close, RSI at least 40 and rising |
| Forming when | Broke out without volume, or within 3% of the level in an uptrend | Uptrend and near EMA20 but no confirmation |
| Missed entry | Uptrend and broke out but more than 1 ATR above the level | n/a |
| Weighted checks | Uptrend 2, breakout 3, volume 2, not extended 1 | Uptrend 3, prior push 1, pulled back 2, bullish bar 2, RSI 1 |

Plan score is the share of weighted checks met (0 to 100). Targets are `entry + risk x multiple` for the configured reward/risk multiples (default 2 and 3); `rewardRisk` reports the first. `validUntil` advances the entry bar by `validBars` trading days, skipping weekends and exchange holidays. A plan is `provisional` while the last candle is still forming. Each plan lists its checks with details, so every state is explainable.

## 4.8 Position sizing

`sizePosition` from capital, risk %, entry, stop and max position %:

- risk budget = capital x risk %
- by risk = floor(risk budget / (entry - stop))
- by capital = floor(capital x max position % / entry)
- shares = max(0, min(by risk, by capital)); `limitedBy` reports `risk`, `capital`, or `invalid` (stop not below entry)
- also returns planned risk (excludes costs and gaps) and capital needed

Defaults come from the config (`sizing`), editable under Settings, Risk and sizing: capital Rs 5,00,000, risk 1%, max position 25%, targets 2R and 3R. Charges are worked out item by item (`src/domain/charges.ts`) from the rates in the config (`charges`): per broker and for all brokers, each with the date they count from. A plan shows the charges and the loss when stopped, and what each target leaves after charges as a multiple of that loss. Slippage and a gap past the stop are not counted.

## 4.9 Market mood

`marketRegime` (`src/domain/regime.ts`) reads the daily closes of the index in `regime.index` (Nifty 500). Demo prices use the demo index, never the real one. Each closed session is:

- **Risk-off**: the close is below the 200-day average.
- **Risk-on**: not that, the 50-day average is above the 200-day one, and it is not lower than 10 sessions ago.
- **Caution**: anything else.

The first session with all the averages sets the mood. After that it changes only when 5 sessions in a row are on the same side of it (all better, or all worse), and then to the one nearest to it among those five. All these numbers are in the config (`regime`). About 270 sessions are published, so the mood is known for about the last 60; when no change falls in them it says "since at least".

## 4.10 Trade rules

`applyRules` (`src/domain/rules.ts`) sizes a plan and decides whether it may be taken. An open or forming setup is refused, with the reason, when:

1. the market is Risk-off, or
2. all sales together are `limits.maxFallPct` (10%) of the capital or more below their best, and no review was written since, or
3. what you sold this calendar month lost `limits.maxMonthLossPct` (3%) of the capital or more, after charges, or
4. `limits.maxOpen` (5) trades are open, or
5. the open trades and this one would together lose more than `limits.maxOpenRiskPct` (2%) of the capital at their stops, before charges, or
6. swing trades and this one would together take more than `limits.maxSwingPct` (10%) of your money, or
7. its last target earns less than `sizing.minNetReward` (2) times the loss, both after charges.

In Caution the risk per trade is `regime.cautionRiskPct` (50%) of the usual. A refused plan has no buy sentence and no lines on the chart, and never appears under Needs you. The first reason that applies is the one shown. Rules 2 to 5 count the real-money trades in the journal (`bookOf`), and are not checked for demo prices. For rule 6 (`swingMoney`) your money is the long-term holdings at today's value plus the swing capital, and trades count at cost: the open real-money trades and the holdings marked as swing, the larger of the two for the same stock. It is not checked for demo prices or without long-term holdings. When the mood or your trades are not known, the rules that need them are left out and the plan says so. When not even one share fits there are no charges to judge, and the plan says the limits are too small.

**The same bet** (`src/domain/bets.ts`) warns and never refuses. A plan says so when you are in that stock already, or in one of the same industry, or in one whose daily moves match by `bets.alikePct` (60%) or more: the correlation of the changes on the days both have, over the last `bets.days` (120) sessions, with at least `bets.minDays` (60) in common. A move of `bets.splitPct` (25%) or more in a day is left out as a split. It says how much money would be in that bet, and names the trades it could not compare. What counts are the open real-money trades and the holdings marked as swing. Your trades shows the groups and the number of separate bets: 1 / the sum over all pairs of weight × weight × match, by money, with opposite moves counted as unrelated. Not used in the backtester or for demo prices.

## 4.11 Trade journal

`src/domain/journal.ts` works everything out from the trades you recorded:

- **1 R** is what the trade would lose at its stop, charges of both orders included. It is fixed when the trade is entered.
- **Result** = what the sales brought in, less their charges, less what was paid with its charges. In R once every share is sold.
- **Together**: share of wins with its 95% range (Wilson), average R with its 95% range (Student's t), rupees made, and what the same money made in the index of `regime.index` over the same days. Real and paper trades are never mixed.
- An open trade says when its latest price is at or below the stop, or has reached the next target. A price from before the purchase is not used.
- **Pause**: at the limit of rule 2 the page asks for a review of at least 100 characters. Saving it ends the pause, and the fall is counted anew from there. Reviews are private like the trades, and are kept.

## 4.12 Buying range and order note

For an open entry (`src/domain/buying.ts`):

- **Most to pay**: the highest price, on the exchange's price steps, that is inside the entry zone and at which the last target still earns `sizing.minNetReward` times the loss after charges. Targets and stop stay where they are.
- **Shares, cost, charges and losses** are worked out at that price, so paying less only risks less.
- **Skip** when it opens above that price, or below the point where the setup is gone: the broken high for a breakout, the stop for a pullback.
- **Day**: the first trading day after the signal that is not over yet.
- **Jump past the stop**: the loss, with charges, if it opens as far below the stop as its worst opening below its last close in `sizing.gapDays` (250) sessions.
- **Order note**: all of this as text to copy. The app places no order.

A setup that is still forming has none of this yet, and is sized at its trigger.

## 4.13 Backtest

`src/domain/backtest.ts` replays past days, the strategies sharing one account and each by itself. The page (Strategies → Test the strategies) has two tests of the same engine:

- **All years**: the `backtest` job on the server (5.1), over the archive of older prices, with every NSE company there was, those that no longer trade included. Its last result is shown with its date, and it says when settings were saved since.
- **The last year**: on the device, with every NSE stock in the published data, or the demo stocks. Nothing is stored.

It starts on the first day the market mood is known.

- **Signals**: every day a stock passes the universe filters and an entry is open, judged on the bars up to that day only.
- **Splits**: prices are those of each day. Signals between two splits are judged in the shares of that time, and an open trade's shares and prices follow a split.
- **Orders**: that evening, by score and then by turnover, through the same `applyRules` as a plan. An order takes up room and cash at once. The drawdown pause and the cap on swing trades are left out.
- **Buying**: at the next opening, `backtest.slippagePct` (0.1%) worse, if it is within the buying range. A stock with one price all day is not filled.
- **Selling**: at the stop, or at the opening if that is lower; `backtest.firstTargetPct` (50%) at the first target and the rest at the second; what is left after the strategy's `maxHold` (20 or 10 sessions) at the next opening. On a day that reached both, the stop counts. A price that only touches a target does not. A stock without prices any more is sold at its last one.
- **Shown**: return, worst fall and the index beside it, for everything and for the latest `backtest.holdoutPct` (30%); the figures of 4.11; each year beside the index; charges and what was bought as a share of the capital a year, longest time below a high, Sharpe ratio, best and worst trades, and what was not bought and why. A yearly return only from a year on.
- **Not proven** is the heading while there is any doubt: under `minYears` (3), under `minTrades` (50), a loss, a gain that is gone without its best `luckyTrades` (5) or when fills are 0.2% worse, targets 10% nearer or further, or trades held half as long, a loss in the latest part, or no better than the index.

The last year covers about 400 days, of which the first 200 sessions only set the averages, and only stocks that still trade. Both flatter or blur a result, and the page says so. All years uses today's charges, capital and rules throughout, and does not know which stocks were under surveillance.

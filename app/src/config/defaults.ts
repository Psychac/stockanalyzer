/** What the config editor starts from. A test checks that it says exactly what the schema's built-in values say. */
export const DEFAULT_YAML = `# Advofin config. Every save is a new version, and any version can be restored.
# Leave a value out to use the built-in one.

# Position sizing for trade plans
sizing:
  capital: 500000 # rupees
  riskPct: 1 # of capital, risked per trade
  maxPositionPct: 25 # of capital, in one stock
  rr1: 2 # first target, in multiples of the risk
  rr2: 3 # second target
  minNetReward: 2 # a plan is refused when its second target earns less than this many times the loss, after charges
  gapDays: 250 # sessions in which to look for the worst opening drop, for the loss if a price jumps past the stop

# When a new trade is refused because of the trades you already took with real money, as kept under Your trades
limits:
  maxOpen: 5 # trades at the same time
  maxOpenRiskPct: 2 # of capital, lost if every open trade and the new one end at their stops
  maxMonthLossPct: 3 # of capital, lost on what was sold this month; no new trades until the next one
  maxFallPct: 10 # of capital, below the best result of all sales; no new trades until you write a review
  maxSwingPct: 10 # of the long-term holdings and the capital together, in swing trades at the same time

# When a plan warns that it is the same bet as a trade you already have: the same industry, or prices that move together
bets:
  alikePct: 60 # how closely the daily moves must match; 100 is always the same, 0 is unrelated
  days: 120 # sessions to compare
  minDays: 60 # with fewer in common, the prices are not compared
  splitPct: 25 # a move this large in one day is taken for a split and left out

# When the portfolio warns: too much in one place, or a long-term holding that has been weak for long
portfolio:
  maxStockPct: 12 # percent of the long-term holdings, in one company
  maxSectorPct: 30 # percent of the long-term holdings, in one sector
  # Weak is both: closes below this average for this many sessions in a row, and this far under the highest price
  weakAverage: 200 # days
  weakSessions: 60 # together with the average, no more than the sessions of prices there are (about 270)
  weakFallPct: 30
  weakHighSessions: 250 # sessions to look back for the highest price, about a year
  staleDays: 7 # days after which to ask whether an account kept by hand is still right

# What to buy of gold and silver each week
metals:
  goldPct: 10 # percent of all holdings that gold should be
  goldBand: 3 # points above or below that are fine
  goldWeekly: 0 # rupees you usually buy each week; 0 is not set
  silverPct: 5
  silverBand: 2
  silverWeekly: 0
  belowTimes: 1.5 # times the usual amount, when below the range
  sellBands: 2 # selling some is suggested this many times the band above the target

# How strategies are tested on past prices
backtest:
  slippagePct: 0.1 # percent, how much worse than the price every order is filled
  firstTargetPct: 50 # percent of the shares sold at the first target, the rest at the second
  holdoutPct: 30 # percent of the days, the latest ones, that are also judged by themselves
  # A result is marked as weak with fewer trades or years than these, or when its best few trades made all of the gain
  minTrades: 50
  minYears: 3
  luckyTrades: 5

# The market mood: Risk-on, Caution or Risk-off. Risk-off refuses every new trade.
regime:
  index: "NSE:NIFTY500" # one of the indices under market
  # Below the slow average is Risk-off. Risk-on needs the fast one above the slow one and not falling. Anything else is Caution.
  fastDays: 50
  slowDays: 200
  turnSessions: 10 # the fast average is falling when it is lower than this many sessions ago
  holdSessions: 5 # sessions in a row before the mood changes
  cautionRiskPct: 50 # percent of your usual risk per trade, in Caution

# Work that runs by itself. The time (20:00 IST) is set in vercel.json.
jobs:
  nightly: [ ingest, calendar ] # in this order

# The nightly market data
market:
  # A stock joins on a day its turnover reaches the first value (rupees), and is set aside when its average falls below the second.
  # Every session counts, also those without a trade. It is back once its average over the recent sessions reaches the first value.
  # Changes apply from the next update; use Rebuild all to apply them to past days.
  admitTurnover: 5000000
  keepTurnover: 2500000
  recentSessions: 20
  # When one exchange has a day and the other's file is missing, wait this many days for it before going on without.
  waitDays: 5
  # Shown in this order. "upstox" is the name of the index at Upstox, which has the past
  # prices and those of BSE. "nse" is its name in NSE's own daily file, needed only when it differs from the one after the bar.
  indices:
    - { id: "NSE:NIFTY50", name: Nifty 50, upstox: "NSE_INDEX|Nifty 50" }
    - { id: "BSE:SENSEX", name: Sensex, upstox: "BSE_INDEX|SENSEX" }
    - { id: "NSE:NIFTYBANK", name: Bank Nifty, upstox: "NSE_INDEX|Nifty Bank" }
    - { id: "NSE:NIFTYIT", name: Nifty IT, upstox: "NSE_INDEX|Nifty IT" }
    - { id: "NSE:NIFTYFIN", name: Fin Services, upstox: "NSE_INDEX|Nifty Fin Service", nse: Nifty Financial Services }
    - { id: "BSE:BANKEX", name: Bankex, upstox: "BSE_INDEX|BANKEX" }
    - { id: "NSE:NIFTYMID", name: Midcap Select, upstox: "NSE_INDEX|NIFTY MID SELECT", nse: Nifty Midcap Select }
    - { id: "NSE:NIFTY500", name: Nifty 500, upstox: "NSE_INDEX|Nifty 500" }
    - { id: "BSE:BSE500", name: BSE 500, upstox: "BSE_INDEX|BSE500" }
    - { id: "NSE:INDIAVIX", name: India VIX, upstox: "NSE_INDEX|India VIX" }

# Prices from a broker, while the market is open
live:
  staleSec: 30 # without a new price for this many seconds, prices are marked as stale

# What a delivery trade costs. Each line of rates counts from its date until the next one.
charges:
  broker: upstox # whose rates trade plans use
  brokers:
    # brokerage is a percentage of the order, never below Min or above Max rupees. dpPerSale: rupees for each stock sold in a day
    - { id: upstox, name: Upstox, from: "2026-03-01", brokeragePct: 0, brokerageMin: 20, brokerageMax: 20, dpPerSale: 20 }
  common:
    # the same at every broker. Stamp duty is on buying only
    - { from: "2026-03-01", sttPct: 0.1, nsePct: 0.00307, bsePct: 0.00375, stampPct: 0.015, sebiPerCrore: 10, gstPct: 18 }

# Tax on what you sell
tax:
  longTermMonths: 12 # shares held for more than this many months count as long-term
  slabPct: 30 # your highest income tax slab, for gains that are taxed as income
  sttPct: 0.1 # securities transaction tax on shares, which may not be deducted from a gain
  # Rates in percent, from the year that starts in April of "from" until the next in this list
  years:
    - { from: 2025, equityShortPct: 20, equityLongPct: 12.5, equityLongFree: 125000, otherLongPct: 12.5, cessPct: 4 }
  # Funds with these words in the name are not taxed like shares: "other" as gold is, "debt" always as income
  words:
    other: [ gold, silver, nasdaq, s&p 500, hang seng, fang, msci ]
    debt: [ liquid, overnight, gilt, g-sec, gsec, sdl, bond, debt, 1d rate ]
  kinds: {} # your own choice for a stock: equity, other or debt

# What the built-in scanners start from, where one does not set its own
scanners:
  minPrice: 50 # rupees
  minAvgTradedValueCr: 5 # rupees crore a day, 20-day average
  # These apply to every scan, your own scanners included. A scanner can also ask for them itself.
  includeSme: false # stocks on the SME platforms
  skipT2t: false # trade-for-trade stocks
  skipLocked: false # stocks that look to have closed at their price limit
  includeWatched: false # stocks an exchange keeps under surveillance: ASM, GSM or ESM
  includeUnchecked: false # stocks not on NSE's surveillance list, so only on BSE
  # Weights, 0 to 5
  ranking:
    trend: 3
    relStrength: 2
    volume: 2
    momentum: 1
`

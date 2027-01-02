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
  newDays: 30 # under this many days a holding is too new to compare with the index
  unlistedDays: 15 # new or free shares may be without a price this many days; until then they count at cost
  yardstick: "NSE:NIFTY500" # what your money is compared with; one of the indices under market
  comingDays: 45 # Mine shows what comes up within this many days
  taxWaitDays: 90 # advice to sell some waits for a lower tax at most this many days

# What to buy of gold and silver each week
# Companies that parted: for every "per" shares of "from" you got "get" of "to", which take costPct percent of what you paid
demergers:
  parted:
    - { from: "NSE:TMPV", to: "NSE:TMCV", toName: Tata Motors, date: 2025-10-14, get: 1, per: 1, costPct: 31.15 }

metals:
  goldPct: 10 # percent of all holdings that gold should be
  goldBand: 3 # points above or below that are fine
  goldWeekly: 0 # rupees you usually buy each week; 0 is not set
  silverPct: 5
  silverBand: 2
  silverWeekly: 0
  belowTimes: 1.5 # times the usual amount, when below the range
  sellBands: 2 # selling some is suggested this many times the band above the target

# Funds that trade like shares (ETFs)
funds:
  thinTurnover: 10000000 # rupees a day; below this a fund is marked as thinly traded
  # What a fund follows, from its symbol or name. The first line with a word in either counts; spaces, dots and capitals do not.
  # kind: index, sector, strategy, metal, foreign, bond or cash
  follows:
    - { name: "Cash", kind: cash, words: [ "liquid", "liq", "overnight", "cash", "1d rate", "money market" ] }
    - { name: "Government and other bonds", kind: bond, words: [ "gilt", "gsec", "g-sec", "sdl", "bond", "ebbetf", "bbetf" ] }
    - { name: "Gold and silver together", kind: metal, words: [ "gold silver", "gold and silver", "silver gold" ] }
    - { name: "Silver", kind: metal, words: [ "silver", "silv", "sbisil", "slvr" ] }
    - { name: "Gold", kind: metal, words: [ "gold" ] }
    - { name: "Nasdaq", kind: foreign, words: [ "nasdaq", "mon100", "monq50" ] }
    - { name: "S&P 500", kind: foreign, words: [ "s&p 500", "masptop50" ] }
    - { name: "US technology giants", kind: foreign, words: [ "fang" ] }
    - { name: "Hang Seng Tech", kind: foreign, words: [ "hang seng tech", "mahktech" ] }
    - { name: "Hang Seng", kind: foreign, words: [ "hang seng", "hngsng" ] }
    - { name: "Equal weight", kind: strategy, words: [ "equal", "100ew", "eqlwt", "top10add" ] }
    - { name: "Low volatility", kind: strategy, words: [ "low vol", "alpl30" ] }
    - { name: "Momentum", kind: strategy, words: [ "moment", "mom30", "mom50", "mommidcap", "mommidtm", "mommtm", "midmtm", "smidmom", "midmom" ] }
    - { name: "Quality", kind: strategy, words: [ "qual", "qlity" ] }
    - { name: "Alpha", kind: strategy, words: [ "alpha" ] }
    - { name: "Value", kind: strategy, words: [ "value", "val30", "valetf", "nv20" ] }
    - { name: "Dividend", kind: strategy, words: [ "dividend", "divopp" ] }
    - { name: "Growth sectors", kind: strategy, words: [ "hdfcgrowth" ] }
    - { name: "Shariah", kind: strategy, words: [ "shariah" ] }
    - { name: "PSU Bank", kind: sector, words: [ "psu bank", "psubnk", "psubk", "bank psu" ] }
    - { name: "Private Bank", kind: sector, words: [ "private bank", "pvt bank", "pvtban", "pvtbnk", "pvtbk" ] }
    - { name: "Bank", kind: sector, words: [ "bank", "bnketf", "nifban", "banetf" ] }
    - { name: "Insurance", kind: sector, words: [ "insur" ] }
    - { name: "Financial Services", kind: sector, words: [ "financial", "finietf", "bfsi" ] }
    - { name: "IT", kind: sector, words: [ "nifty it", "itbees", "itetf", "itietf", "itadd", "itaxis", "itbeta", "information technology", "nifit", "sbiit", "kotakit", "birlaslamc - tech" ] }
    - { name: "Health and pharma", kind: sector, words: [ "health", "pharma", "hospi" ] }
    - { name: "Auto and electric vehicles", kind: sector, words: [ "auto", "evietf", "electric vehicle", "evindia", "growwev" ] }
    - { name: "Consumption", kind: sector, words: [ "fmcg", "consum" ] }
    - { name: "Metal", kind: sector, words: [ "metal", "nimeg" ] }
    - { name: "Infrastructure", kind: sector, words: [ "infra" ] }
    - { name: "Oil, gas and power", kind: sector, words: [ "oil", "energy", "power" ] }
    - { name: "Realty", kind: sector, words: [ "realty", "rlty" ] }
    - { name: "Defence", kind: sector, words: [ "defence", "defenc", "sbidef", "defnc" ] }
    - { name: "Public sector companies", kind: sector, words: [ "cpse", "bharat 22", "abslpse", "icicib22", "bharatiwin", "growwrail" ] }
    - { name: "Manufacturing", kind: sector, words: [ "manufac", "manufg", "makeindia", "mamfg" ] }
    - { name: "Commodities", kind: sector, words: [ "commo" ] }
    - { name: "Capital markets", kind: sector, words: [ "capital market", "capitalmkt", "mocapital", "growwcapm" ] }
    - { name: "Chemicals", kind: sector, words: [ "chemical", "growwchem" ] }
    - { name: "Cement", kind: sector, words: [ "cement", "cemnt" ] }
    - { name: "Internet and digital", kind: sector, words: [ "internet", "digital", "growwnet", "tnidetf" ] }
    - { name: "Tourism", kind: sector, words: [ "tourism", "motour" ] }
    - { name: "Multinational companies", kind: sector, words: [ "kotakmnc" ] }
    - { name: "Sensex Next 30", kind: index, words: [ "snxt30", "sensex next 30" ] }
    - { name: "Next 50", kind: index, words: [ "next 50", "junior" ] }
    - { name: "Large and midcap", kind: index, words: [ "largemidcap", "elm250" ] }
    - { name: "Large, mid and small", kind: index, words: [ "multicap" ] }
    - { name: "MSCI India", kind: index, words: [ "msci india" ] }
    - { name: "Smallcap", kind: index, words: [ "small", "sml100", "sml250" ] }
    - { name: "Midcap", kind: index, words: [ "midcap", "mid150", "midselect", "midsel", "mid100" ] }
    - { name: "Nifty 500 and wider", kind: index, words: [ "nifty 500", "bse 500", "nifty500", "bse500", "total market", "aonetotal", "birlatotal" ] }
    - { name: "Nifty 100", kind: index, words: [ "nifty 100", "nif100", "top100" ] }
    - { name: "Sensex", kind: index, words: [ "sensex", "licnetfsen" ] }
    - { name: "Nifty 50", kind: index, words: [ "nifty 50", "niftybees", "niftyetf", "niftyietf", "niftycase", "niftyadd", "niftybeta", "niftybetf", "niftyaxis", "nifty1", "bslnifty", "enifty", "monifty", "hdfcnifty", "ivzinnifty", "growwnifty", "aonenifty", "qnifty", "licnetfn50", "idfnifty" ] }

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

# The older prices, collected by a job of their own
archive:
  fromYear: 2005 # as far back as to ask; an exchange can have less
  shards: 64 # files per exchange. More of them are smaller, so a chart loads faster, but uploads are limited to 2,000 a month
  atOnce: 3 # days asked for at the same time, per exchange
  matchDays: 400 # a symbol that comes back after more days than this, at another price, is another company
  renewDays: 300 # days after which the job adds the time since. The app itself holds about 380 days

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
    other: [ gold, silver, nasdaq, s&p 500, hang seng, fang ]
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

# Choices to review

Choices built into the app that affect what it shows or does. Many were made while building, without asking you first. This list was checked against the code on 31 Dec 2026. The full log, with the reasons, is in [decisions.md](decisions.md).

**How to answer:** write *keep*, or what you want instead, in the last column, or say it in the chat ("change 2 and 14"). An empty box means it stays as it is. This file is public, so leave out amounts of your own.

**Where it can be changed:**

- **App**: a setting under More.
- **Config**: a value that has no field in the app yet, so ask for it.
- **Code**: a rule in the code, so ask for it.

## Look at these first

These may surprise you, or I would change them.

| No | What happens now | What I suggest | Your answer |
| --- | --- | --- | --- |
| 1 | **Fixed on 31 Dec 2026: splits and bonuses in your own shares and trades.** The app now asks on the holding or trade, and changes it only when you agree. It knows of events of about the last year. Where NSE’s list has no terms, as for companies on BSE alone, it only warns, and only when the price changed by 25% or more | Keep | |
| 2 | **Fixed on 31 Dec 2026: "Needs you" and risky stocks.** A stock under surveillance, or one that looks stuck at its upper limit, no longer shows there. Its line in your list says why. SME stocks still can, with the lot warning on their page | Keep | |
| 3 | **Fixed on 31 Dec 2026: tax on MSCI India ETFs.** They now count like shares. If you ever hold a foreign MSCI fund, set its kind on the sale in the tax report | Keep | |
| 4 | **Fixed on 31 Dec 2026: large falls and the weakness check.** A holding that moved 25% or more in one day is now checked like any other. Only stocks priced by a broker alone are still skipped, as those prices may not follow splits | Keep | |
| 5 | **REITs, InvITs and sovereign gold bonds are not in the shared prices** (Embassy, Mindspace, IndiGrid and so on). Without a broker price, such a holding has no value in the portfolio. Gold bonds then count at cost in the gold share | Add them for holdings only, if you own any | |
| 6 | **Two full-size trades use up all your risk.** Each risks 1% and all open trades together may risk 2%, so the limit of 5 trades is reached only with smaller ones | Your call: 2% is the careful choice, 3 to 5% makes room for more trades | |
| 7 | **Stocks listed only on BSE are left out of scans.** Their surveillance status is not known, as BSE's list cannot be downloaded | Keep | |
| 8 | **ETFs can never be scanned or backtested**, and there is no setting for it | Keep | |

## Which stocks are in the app

| No | What the app does | Effect | Change in | Your answer |
| --- | --- | --- | --- | --- |
| 9 | A stock joins on a day ₹50 lakh of it is traded. It is set aside when its average falls under ₹25 lakh, unless its last 20 sessions averaged ₹50 lakh | Rarely traded stocks and ETFs cannot be found by search or scans, unless a broker supplies them | App | |
| 10 | Of NSE, only ordinary, trade-for-trade and SME shares are taken, and ETFs | Bonds, REITs, InvITs and partly paid shares are missing, and so are companies that break listing rules (series BZ and SZ) | Code | |
| 11 | Of BSE, only company shares are taken | No ETFs on BSE, and no shares with special voting rights | Code | |
| 12 | About 260 sessions of prices are kept, roughly a year | "Year" figures, highs and lows look back no further | Code | |
| 13 | The sector is known for about 4 in 10 NSE stocks, those in Nifty's free lists | The rest show no sector. Filtering a scan by sector leaves them out, and the scan says how many | Later phase | |

## Companies and ETFs

| No | What the app does | Effect | Change in | Your answer |
| --- | --- | --- | --- | --- |
| 14 | A fund is known by its ISIN, the official number of a security: INF for funds, INE for companies | **GOLDIAM, SKYGOLD, SHANTIGOLD, MOIL, OIL and PNBGILTS stay companies**, whatever their names suggest. They are in scans and the market summary, and not in the ETF list | Code | |
| 15 | Without an ISIN, a name or symbol with ETF or BEES is a fund | A fund without either would pass for a company until its ISIN is known | Code | |
| 16 | What an ETF follows is guessed from words in its name. The first match counts | A wrong guess puts it in the wrong group. Unknown ones are under Others | Config | |
| 17 | Some groups are broad: Midcap 100, 150 and Select are together, so are all government bonds, and "Nifty 500 and wider" | Returns inside a group can differ because the index differs, not because one fund is worse | Config | |
| 18 | An ETF is called thinly traded under ₹1 crore a day | A warning on its page and in the list | Config | |
| 19 | ETF returns are of the price only, without dividends | Funds that pay dividends look slightly worse | Code | |
| 20 | An ETF has no trade plan and never "needs you" | You see what it follows, how much it trades, and similar funds instead | Code | |

## Markets page

| No | What the app does | Effect | Change in | Your answer |
| --- | --- | --- | --- | --- |
| 21 | Rising and falling, highs and lows, and biggest moves count companies only, no ETFs | Asked for by you. Shows after the next nightly run with the new version | Code | |
| 22 | SME, trade-for-trade and watched stocks do count there | They can appear among the biggest moves | Code | |
| 23 | Biggest moves need ₹5 crore traded a day on average. The top 5 are shown | A small stock that jumped 20% is not there | Code | |
| 24 | A high or low is of the closing price, over about a year, for stocks with at least 120 sessions | Other sites use the day's highest price, so their counts differ | Code | |
| 25 | "Needs you" looks only at stocks in your list, not at the whole market | To find new ones, run a scan | Code | |

## Scans

| No | What the app does | Effect | Change in | Your answer |
| --- | --- | --- | --- | --- |
| 26 | Built-in scanners need a price of ₹50 and ₹5 crore traded a day (₹10 crore for Positional trend) | Cheaper and smaller stocks are left out | App | |
| 27 | SME stocks are left out | The scan says how many | App | |
| 28 | Stocks under surveillance (ASM, GSM, ESM) are left out | The scan says how many | App | |
| 29 | If no surveillance list can be read, nothing is left out for it | Watched stocks may appear that day. The scan says so | Code | |
| 30 | Trade-for-trade stocks, and those stuck at a price limit, stay in | They are marked in the results | App | |
| 31 | The score weighs trend 3, strength against the index 2, volume 2, momentum 1 | Decides the order of results. It is not a chance of success | App | |
| 32 | A company on both exchanges is shown once, as its NSE listing | You can switch this off on the Swing page | App | |

## Trade plans

| No | What the app does | Effect | Change in | Your answer |
| --- | --- | --- | --- | --- |
| 33 | It starts from ₹5 lakh of capital, 1% risk per trade and at most 25% in one stock | Decides how many shares a plan suggests | App | |
| 34 | Targets are 2 and 3 times the risk. A plan is refused when the second earns under 2 times the loss after charges | Small trades are often refused, as charges eat the gain | App | |
| 35 | Breakout: a close above the high of 20 days, with 1.5 times the usual volume, in an uptrend. The entry stays open 3 sessions | Other breakouts are not suggested | Code | |
| 36 | Pullback: a rising stock back within 2.5% of its 20-day average that turns up again. The entry stays open 2 sessions | Deeper dips are not suggested | Code | |
| 37 | New trades are refused: in Risk-off, with 5 trades open, with 2% at risk, after losing 3% in a month, or after a fall of 10% until you write a review | Only the first reason that applies is shown | App, except Risk-off | |
| 38 | Swing trades may take 10% of your long-term holdings and trading capital together | With small holdings this can be well below your trading capital. Not checked when you have no long-term holdings | App | |
| 39 | These limits count real-money trades you recorded, and never stop you from recording one | A trade you did not record is not counted | Code | |
| 40 | The market mood comes from the Nifty 500. Below its 200-day average is Risk-off. Caution halves the risk. It changes only after 5 sessions in a row | It reacts about a week late, on purpose | Config | |
| 41 | Charges are Upstox's, for every account | Groww and ICICI Direct cost differently | Config | |
| 42 | "The same bet" means the same industry, or prices that match by 60% over 120 sessions. It only warns | You can still take both trades | Config | |

## Prices, splits and limits

| No | What the app does | Effect | Change in | Your answer |
| --- | --- | --- | --- | --- |
| 43 | Splits and bonuses follow NSE's list, and the previous close where the list has nothing | Companies on BSE alone depend on the previous close, which can be wrong | Code | |
| 44 | When both exist and disagree, the one nearer to the day's opening price is used | Rare. The nightly job reports each one | Code | |
| 45 | Ordinary dividends are not adjusted | A stock seems to fall a little on its dividend day, as on most charts | Code | |
| 46 | On the day of a split, a live price is compared with the old close | It looks like a big fall until that evening's update | Code | |
| 47 | "At its limit" is worked out from the day's prices | Against NSE's list of one day it found 43 of 52, and marked 2 wrongly. It is not checked for BSE | Code | |
| 48 | Prices are updated at 20:00. Live prices need a broker, and only cover NSE stocks you follow, hold or trade | Everything else shows the last close, with its date | Code | |
| 49 | Live prices are marked stale after 30 seconds without a new one | A slow connection can show "Stale" now and then | Config | |
| 50 | If one exchange's file is missing, the app waits 5 days for it, then goes on without | That exchange stays on its older date until then | App | |
| 51 | The holiday list is in the code. The nightly job compares it with NSE's and only warns | A sudden holiday shows wrongly until corrected. Prices are not affected | Code | |

## Holdings and tax

| No | What the app does | Effect | Change in | Your answer |
| --- | --- | --- | --- | --- |
| 52 | A holding is long-term until you mark it as swing | Decides which limits it counts for | App, for each holding | |
| 53 | It warns above 12% in one company and 30% in one sector, of long-term holdings | ETFs never count as one company. Unknown sectors are not checked | App | |
| 54 | "Weak" is 60 sessions in a row below the 200-day average, and over 30% under the high. It never says sell | A newly listed stock is not checked until it has about 260 sessions | App for 60 and 30%, Config for the average | |
| 55 | It asks after 7 days whether an account kept by hand is still right | A reminder on Portfolio | App | |
| 56 | The oldest shares are sold first. Those bought and sold on one day are matched with each other first | Decides the gain and the tax | Code | |
| 57 | Long-term starts the day after 12 full months | One day late is safe, one day early costs tax | Config | |
| 58 | Losses are taken off before the ₹1.25 lakh that is free of tax | Tax sites disagree on this. Ask your accountant | Code | |
| 59 | Other income is taxed at 30% | Short-term gains on gold ETFs, all gains on debt ETFs, and same-day trades look dearer if your rate is lower | App, Tax report | |
| 60 | The tax report leaves out surcharge, rebates, dividends and losses of earlier years | It is an estimate, not for filing | Code | |
| 61 | A pasted list is read strictly. A line with two possible meanings is left out, with the reason | You may have to add a few lines by hand | Code | |

## Gold and silver

| No | What the app does | Effect | Change in | Your answer |
| --- | --- | --- | --- | --- |
| 62 | Targets are gold 10% (3 points either way is fine) and silver 5% (2 points) | Below the range it suggests 1.5 times your weekly amount, above it nothing | App | |
| 63 | Selling is suggested only above 16% gold or 9% silver, back to the target | Tax and charges are not weighed in that | App | |
| 64 | The share is of everything under Portfolio, swing holdings too, but not of money elsewhere | With mutual funds or deposits elsewhere, your real share is lower than shown | Code | |
| 65 | A fund that holds both metals is not counted | Your share looks lower than it is | Code | |

## Backtest

| No | What the app does | Effect | Change in | Your answer |
| --- | --- | --- | --- | --- |
| 66 | Every order is filled 0.1% worse, and when a day reached both stop and target, the stop counts | Results lean to the careful side | Config, Code | |
| 67 | Half is sold at the first target. What is left is sold after 20 sessions (breakout) or 10 (pullback) | You may trade differently, and then your results differ too | Config, Code | |
| 68 | The cap on swing trades and the pause after a fall are left out | A real account would have taken fewer trades | Code | |
| 69 | **The last year** tests only NSE stocks that still trade. **All years** also has those that are gone, but no BSE stocks | The last year looks better than it was, so go by All years | Code | |
| 75 | All years are tested with today's charges, and with your capital and rules of now | Brokerage and taxes differed in the past, so old years are not exactly what you would have made | Code | |
| 76 | In the past it is not known which stocks an exchange was watching | Some tested trades are ones the app would not show you today | No data for it | |
| 77 | A company that stops trading is sold at its last price | If a company failed, you might really have got less, or nothing | Code | |
| 78 | The long test runs only when you press the button | After you change your rules or collect newer prices, the old result stays. The page says when settings were saved since | Config | |

## Older prices

Only the chart uses these. It gets them when you pull it back to its first bars, or tap a longer stretch such as 5 yr.

| No | What the app does | Effect | Change in | Your answer |
| --- | --- | --- | --- | --- |
| 70 | Goes back to 2005 at most, or to where an exchange's files begin | Crashes before that, such as 2000, are not in tests | Config | |
| 71 | A company that changed its symbol before NSE's files had an ISIN (about 2011) starts at its new symbol | Its chart is shorter than it could be, and the older part stands apart as a company that ended | Code | |
| 72 | A symbol that was away for over 400 days and came back at another price is taken for another company | A company that was suspended for long and split meanwhile can lose its earlier years | Config | |
| 73 | BSE companies that stopped trading before 2024 have no ISIN, only BSE's short name | They cannot be linked to the same company on NSE | Later | |
| 74 | Prices from a connected broker get no older years in front | With a broker connected, the chart of a stock it follows can be shorter | Code | |

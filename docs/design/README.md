# Advofin design

How Advofin looks, and the files to carry on designing from any computer. Every price in here is a sample.

- `canvas/`: every screen as one HTML file, plus `canvas.json`, which places them on the canvas.
- `tools/draw.py`: draws all the screens. `tools/shot.mjs`: measures them and takes pictures.

## See it

- Open any file in `canvas/` in a browser. It works on its own (fonts need a connection).
- Or open the canvas [Advofin design](https://claude.ai/artifact/RSmue94umDK1okKFeWZgmu), signed in to the owner's Claude account: page "Final" has the screens below, page "Proposed" the new structure. An earlier canvas, "Advofin design options", also had the styles that were not chosen; on 1 Jan 2027 its link no longer opened.

| Screen | Light | Dark |
| --- | --- | --- |
| Markets | [FinalHome2](canvas/FinalHome2.dc.html) | [FinalDarkHome2](canvas/FinalDarkHome2.dc.html) |
| Stock page | [FinalStock2](canvas/FinalStock2.dc.html) | [FinalDarkStock2](canvas/FinalDarkStock2.dc.html) |
| Swing | [FinalSwing2](canvas/FinalSwing2.dc.html) | [FinalDarkSwing2](canvas/FinalDarkSwing2.dc.html) |
| More | [FinalMore2](canvas/FinalMore2.dc.html) | [FinalDarkMore2](canvas/FinalDarkMore2.dc.html) |
| Desktop | [FinalDesktop2](canvas/FinalDesktop2.dc.html) | [FinalDarkDesktop2](canvas/FinalDarkDesktop2.dc.html) |

## Yardstick, the chosen direction, in the Sky colours

Everything is one line against its yardstick. **[yardstick.md](yardstick.md) has every rule and its reason**: the investor, structure, taps, colour, type, parts, words, states. Canvas page "Yardstick"; `tools/draw_yard.py` draws it and runs the other two scripts first. Provisionally approved on 1 Jan 2027; the [plan](../plan.md#redesign-yardstick) has the order of building. **New UI work follows it.** The style and rules below describe the screens not yet rebuilt.

- Explained: [Mine](canvas/YardMineWhy.dc.html), [a stock](canvas/YardStockWhy.dc.html), [the parts](canvas/YardParts.dc.html)
- Lists: [Mine](canvas/YardMine.dc.html), [quiet day](canvas/YardQuiet.dc.html), [Watching](canvas/YardWatching.dc.html), [Market](canvas/YardMarket.dc.html), [Strategies](canvas/YardStrategies.dc.html), [Search](canvas/YardSearch.dc.html)
- Market: [Sensex chosen](canvas/YardMarketBse.dc.html), [all indices](canvas/YardIndices.dc.html), [explained](canvas/YardMarketWhy.dc.html); later, with a second market: [India](canvas/YardMarketTwo.dc.html), [US](canvas/YardMarketUs.dc.html)
- Deciding: [To do](canvas/YardTodo.dc.html), [at a stop](canvas/YardStop.dc.html), [before buying](canvas/YardBuy.dc.html), [recording a purchase](canvas/YardAdd.dc.html), [your decisions](canvas/YardYou.dc.html)
- Pages: [a trade](canvas/YardStock.dc.html), [long-term stock](canvas/YardLong.dc.html), [strategy](canvas/YardStrategy.dc.html), [mutual fund](canvas/YardFund.dc.html), [ETF](canvas/YardEtf.dc.html), [full chart](canvas/YardChart.dc.html)
- Finding: [a scan](canvas/YardScan.dc.html), [your own scan](canvas/YardScanEdit.dc.html), [a past test](canvas/YardTest.dc.html)
- More deciding: [what if I sell](canvas/YardSell.dc.html), [gold and silver](canvas/YardMetals.dc.html), [a split or bonus](canvas/YardSplit.dc.html)
- Settings and first use: [settings](canvas/YardSettings.dc.html), [accounts](canvas/YardAccounts.dc.html), [importing](canvas/YardImport.dc.html), [tax](canvas/YardTax.dc.html), [limits](canvas/YardLimits.dc.html), [prices and data](canvas/YardData.dc.html), [first opening](canvas/YardFirst.dc.html), [sign-in](canvas/YardCode.dc.html)
- [Desktop](canvas/YardDesktop.dc.html). Every phone screen also has a dark one: the same name ending in `Dark`, on the canvas page "Yardstick, dark"

## Three directions from scratch, not chosen

Drawn on 1 Jan 2027 because the proposed structure below kept too much of the old design. Each has its own structure, navigation and look. Canvas page "From scratch"; `tools/draw_new.py` draws them (run it after `draw_next.py`).

| Direction | Idea | Opening screen | A stock you own |
|---|---|---|---|
| Signal | One decision at a time; every stock drawn as a price between two others | [SignalNow](canvas/SignalNow.dc.html) | [SignalStock](canvas/SignalStock.dc.html) |
| Agenda | A to-do list with dates | [AgendaDay](canvas/AgendaDay.dc.html) | [AgendaStock](canvas/AgendaStock.dc.html) |
| Map | All you own in one picture, no tabs | [MapHome](canvas/MapHome.dc.html) | [MapStock](canvas/MapStock.dc.html) |

Signal was developed furthest (canvas page "Signal"). Tabs: Now, Own, Markets, Strategies; search is at the top of each. Red is only for what needs the owner, dark for what the app does by itself, a dotted line and hollow dot for paper.

| Signal screen | File | Needs |
|---|---|---|
| Markets | [SignalMarkets](canvas/SignalMarkets.dc.html) | Built, except the sector bars |
| Now, with automatic and paper trades | [SignalMixed](canvas/SignalMixed.dc.html) | Phase 10, live orders, SIP assessment |
| Own: stocks, funds, gold and silver | [SignalOwn](canvas/SignalOwn.dc.html) | Phase 8, SIP assessment |
| A strategy: test, paper, real money | [SignalStrategy](canvas/SignalStrategy.dc.html) | Phase 10, live orders |
| A mutual fund with a SIP | [SignalFund](canvas/SignalFund.dc.html) | SIP assessment |
| An ETF, evaluated | [SignalEtf](canvas/SignalEtf.dc.html) | ETF worth and yearly cost |

## Proposed structure, not chosen yet

Drawn on 1 Jan 2027, when the features had outgrown the screens above. The style and rules stay; the navigation would become Today, Portfolio, Swing and Markets, with settings behind an icon at the top. `tools/draw_next.py` draws them.

| Screen | Light | Dark |
| --- | --- | --- |
| Today, with things to do | [NextToday](canvas/NextToday.dc.html) | [NextDarkToday](canvas/NextDarkToday.dc.html) |
| Today, when nothing needs you | [NextQuiet](canvas/NextQuiet.dc.html) | [NextDarkQuiet](canvas/NextDarkQuiet.dc.html) |
| Portfolio | [NextPortfolio](canvas/NextPortfolio.dc.html) | [NextDarkPortfolio](canvas/NextDarkPortfolio.dc.html) |
| Swing | [NextSwing](canvas/NextSwing.dc.html) | [NextDarkSwing](canvas/NextDarkSwing.dc.html) |
| A stock you are in | [NextStock](canvas/NextStock.dc.html) | [NextDarkStock](canvas/NextDarkStock.dc.html) |
| Markets | [NextMarkets](canvas/NextMarkets.dc.html) | [NextDarkMarkets](canvas/NextDarkMarkets.dc.html) |

## Style

Light and dark follow the phone's setting. Font: Geist, weights 400, 500, 600 and 700, with tabular numbers.

| Colour | Light | Dark | Used for |
| --- | --- | --- | --- |
| Background | `#f5f5f3` | `#0f1012` | The page |
| Panel | `#ffffff` | `#1a1c1f` | Cards, navigation, fields |
| Soft | `#ebebe7` | `#26292d` | Chips, icon and score backgrounds |
| Line | `#e3e3df` | `#2c2f33` | Chart gridlines only |
| Text | `#15171a` | `#f3f3f0` | Text; also the fill of the selected item and main button |
| Text on fill | `#ffffff` | `#0f1012` | Text on that fill |
| Quiet text | `#5b6068` | `#a0a4aa` | Labels, notes, dates |
| Up | `#0a7544` | `#3fd08f` | Rises, targets, passed checks |
| Down | `#b93329` | `#ff8080` | Falls, stops, failed checks |
| Needs you | `#fbf4dd` | `#26231b` | Background of the one card for a stock that needs you |
| Needs you, label | `#7d5600` | `#e9c46a` | Its label and arrow |

| Text | Size and weight |
| --- | --- |
| Price on the stock page | 40, 600 |
| Screen title | 25 to 28, 600 |
| The plan | 22, 600 |
| Card title | 18, 600 |
| Stock name, price in a list | 16, 600 |
| Body | 15, 400 |
| Notes and labels | 13 |

Corners: cards 18, chips and round buttons fully round, change chips 7. Card padding 18, gap between cards 12, screen edge 16.

## Rules

1. Cards are separated by space, never by ruled lines or borders.
2. Colour means up, down or "needs you". Everything else is black, white and grey.
3. The "needs you" card appears only when a stock has an open entry or needs action, and is absent otherwise. It is a tint, never a solid yellow block. The whole card opens the stock.
4. Each stock in a list has a one-line note in plain words. It is bold only when an entry is open.
5. The plan is a sentence: "Buy 277 shares near ₹392. Get out below ₹374. Aim for ₹428, then ₹446." Cost and possible loss follow underneath.
6. A change is a small chip; the bigger the move, the stronger its colour, up to 3%. The sign is always shown, so colour is never the only clue.
7. Titles say what happened ("6 stocks are pulling back in an uptrend"), not the name of the screen.
8. Touch targets are at least 44 px and text contrast at least 4.5 to 1.
9. Navigation is Markets, Portfolio, Swing, More. On a desktop the list and the stock sit side by side.

## Carry on designing

`draw.py` needs Python 3.12 or later and `shot.mjs` needs Node 22 or later and Chrome (set `CHROME` to its path if it is not in the usual Windows place). From `docs/design/tools`:

```
python draw.py                     # draws the screens; prints LOW if a text colour is too faint
node shot.mjs <folder> measure     # saves screen heights; run draw.py again after it
node shot.mjs <folder>             # pictures of every screen, light and dark
```

- Change the style in `draw.py`: the colours are in `FINAL`, with up and down in `U`.
- `draw.py` rewrites every file ending in `2.dc.html`. To design by hand, use another file name and add it to `canvas.json`; it is then left alone.
- To update the online canvas, ask Claude to put the files from `canvas/` into that artifact under `project/`. It must read the current version first, so changes made on the canvas are not lost.
- This repository is public: sample data only, never real holdings.

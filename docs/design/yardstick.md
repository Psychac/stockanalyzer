# Yardstick: the design and its reasons

Every screen asks one question: **is this doing better than its yardstick?** This file says what each part is, and why, so that building it needs no new design decisions. The drawings are in `canvas/Yard*.dc.html`; `tools/draw_yard.py` draws them from one kit of parts, and its colours and sizes are the ones below.

If a part has no reason here, leave it out. If a new screen needs something this file does not answer, add the answer here first.

## 1. The investor

One person, on a phone, with their own money. Mostly long-term stocks, a few trades, funds, gold and silver. They open the app at these moments:

| Moment | What they ask | What answers it |
| --- | --- | --- |
| Before 9:15 | Is there something to do today? | The bar at the foot. Nothing there means no |
| 9:15 to 15:40 | Is a trade near its stop? | Trades, first in Mine, with the room left |
| After the close | What changed, what do I do tomorrow? | The bar, then To do. Prices say "closed" |
| The weekend | Am I doing well? What should I change? | The sentence, the gap, Your decisions |
| Someone names a stock | What is it, should I care? | Search, then the stock's page |
| They want to buy | Is this a good idea? | Before buying |
| A price falls through the stop | Do I really have to sell? | At a stop |
| March | What about tax? | Coming up; the tax report in Settings |

The screens do not rearrange themselves by time of day. Only the words and the bar change, so that things stay where the hand expects them.

### Habits that cost money, and the answer to each

| Habit | Known as | What the design does |
| --- | --- | --- |
| Looking daily and feeling each loss | Myopic loss aversion (Benartzi and Thaler, 1995) | Opens on a year. Today is small and grey |
| Selling winners, keeping losers | Disposition effect (Shefrin and Statman, 1985) | At a stop: your own words, what waiting cost, would you buy it today. The price leads the page, not your gain |
| Trading too much | Barber and Odean, 2000 | The yardstick "left alone". Hold pages have no dark button |
| Buying what is in the news | Barber and Odean, 2008 | Biggest moves are closed until asked for |
| Judging a decision by its result | Outcome bias | Finished trades sorted by whether the plan was kept |
| Deciding in the heat | Answer: plan ahead (Gollwitzer, 1999) | "What would prove you wrong?" when buying, shown again at the stop |

Never used: streaks, badges, confetti, countdowns, "others are buying", flashing prices, a red number for an ordinary fall.

## 2. Yardsticks

| Thing | Yardstick | Number shown | Why this one |
| --- | --- | --- | --- |
| All your money, a long-term stock, a fund | The same rupees in the Nifty 500 on the same dates | Points ahead or behind; rupees in the sentence | It is the real alternative: an index fund |
| A trade | Its stop | How far the price can fall before it, in % | A trade is judged by its plan, not by the index |
| A watched stock | The price you wait for | How far to go, in % | Nothing else about it matters yet |
| A strategy | Nifty 500, after charges | Points | As above |
| An index | Its own 200-day average | % above or below | One day says nothing; this tells a calm market from a falling one. The market mood uses the same average, of the Nifty 500 |
| An ETF, when buying | What it is worth | % dearer or cheaper | The one cost you can avoid by choosing another |
| Your decisions | Your money, had you changed nothing since January | Rupees | Shows whether the effort paid |

Rules for the sums:

- Like with like: both sides without dividends, or both with. Say which in Numbers.
- Each purchase is compared from the day you bought to the day you sold, with its charges. So the stocks add up to the total.
- Both percentages are of the same money: what it was worth on the first day, and what you added since. So points and rupees always agree. The Nifty 500 then shows what **your** rupees would have made in it, which differs from its own rise when you added money on the way.
- Under 30 days there is no comparison. The row says "New".
- A holding without a purchase date is left out, and the page says which and how to fix it.
- "Ahead" for an ETF means cheaper than its worth, so orange is always the bad side.
- "Left alone" keeps what you held on 1 January, with splits and bonuses, and adds new money to it in the same proportions.

## 3. Structure

Four lists and a search: **Mine, Watching, Market, Strategies**, from your money outwards. Anything in a list opens **one kind of page**. Words, not icons, because no icon means "strategies". Settings is an icon on Mine, top right: it is needed about once a month, so it gets the place furthest from the thumb.

Every list, top to bottom: name and day, the number, a sentence, the gap, rows. Watching and Strategies have no total worth showing, so they start at the sentence.

Every page, top to bottom:

| Part | Answers | Why there |
| --- | --- | --- |
| Name, place in the list, arrows | Where am I? | The arrows make a weekly look through everything one tap each |
| Price or value, today small | What is it now? | The fact before the opinion |
| A sentence | What does that mean? | Nobody should have to read a chart |
| The gap | Since when, how much? | |
| What to do | What now? | As an order: "Hold. Nothing to do." |
| Why | Says who? | Passed and failed checks together, all of them, each with its figure. The result on past prices is always shown |
| Numbers | Details | Looked up, not decided on, so low and without colour |
| Your note | What did I think? | |
| Two buttons | | At the thumb. Looking before doing |

Order of rows: something to do first, then the largest. In Trades, the least room first. In Watching, the closest first.

### Mine, in detail

| Part | Rule | Why |
| --- | --- | --- |
| How far back | 6M, 1Y, 3Y and All, but only those shorter than you have held anything. It opens on a year | Two choices with the same answer are one too many |
| The sentence | Two figures of the sum: about ₹16,000. "Lost more" and "ended behind" when you lost, so that it never says you made what you did not | It is for meaning |
| The sums | Finished days only. The value above them may be live | A comparison that flickers says nothing |
| Left out | Right under the gap, each reason once, with "Give the dates" | The sentence is only as true as what is in it |
| Give the dates | All purchases without one on one sheet, the largest first. Empty ones stay as they are | One visit instead of one for each stock |
| A row under 30 days old | "New" in place of points | |
| Over a limit, weak for long, a split to confirm | In the second line, dark, and first in the list | |
| Swing holdings | Under Trades. Without a recorded trade: "no stop written down" | Their yardstick is a stop |
| Nothing needs you | Said large, then what comes up within 45 days, at most 4. What you own is one closed row | Nothing to do is an answer, and looking at every stock on a quiet day invites doing something |
| Any other day | The list is open, and what comes up stands below it | |
| In figures | A page of its own: what you paid, gains, sectors, groups, accounts, how long held. Its row says so when a sector is too large | Looked up now and then, not decided on |

### A page, in detail

| Part | Rule | Why |
| --- | --- | --- |
| Arrows | Up is the one before it in the list, down the next, and "2 of 14" says where you are. Only when it was opened from a list. Back leads to the list, not through every page you passed | |
| Price | Without ₹ and without colour; beside it the change, and always the day or "Live" with the time | A fact, and a number is only as good as its date |
| A trade | Opens on the stop: three months of candles, the stop solid with a darker area below, the next target dotted, each with its price. "Sell half" while another target follows, then the rest | |
| A trade's checks | As they were the day before you bought, with that day | Today's checks would say that a good purchase was a bad one: after a pullback the price has left its average |
| Something you hold | Your money in it against the same money in the Nifty 500. Without a date: the price over a year, and the question for the date right below | |
| Order of what to do | Entries that are wrong, a split, no stop written down, too large, weak for long, nothing | The first ones make the later ones wrong |
| Trim | As many as bring it under your limit when what you sell leaves your holdings too. From a later day when the tax is then less and that day is within 90 days | Then it is enough, whatever you do with the money |
| One you do not own | The plan's chart only when there is a plan. "Buy" only when such plans beat the index on past prices; else "Leave it, or try it on paper" | Lines on a chart look like advice |
| An ETF | As above, against the Nifty 500 until its worth is known. Others that follow the same come before the numbers | |
| An index | Against its own 200-day average. Nothing to do, so no such part. India VIX has neither | |
| If you think of buying more | The setups of a stock you own, as one closed row | They are for a new purchase, not a reason to hold |
| The two buttons | Stand still above the lists on a phone. Hold: both quiet. At a stop: "I sold it" in red. No stop written down: "Record the trade" dark | |
| Follow | One of the two buttons on what you do not own; else under Your note | You need not follow what you own |
| Full chart | A page of its own, with Back. Its candles are chosen by name ("Daily"), so "1M" can only mean a month back | |

### Exchanges and markets

Two different things, so they are shown in two different ways:

- **An exchange** is a place where companies of one market are listed. NSE and BSE list mostly the same companies, in the same money, at the same hours. So they **share a page**: a switch between them would show nearly the same page twice, and make one of them the lesser.
- **A market** has its own money, hours, holidays, indices and tax. So each has **its own page**, built from the same parts.

| Part of Market | Rule | Why |
| --- | --- | --- |
| Main indices | One for each exchange, side by side at the top, with the day's change. The one tapped is drawn | Nifty 50 and Sensex weigh the same |
| What it means for you | For a market you have rules for: are new trades allowed, and by which index. For one in other money: what it made in rupees, split into shares and currency | The next question after "how is the market?" |
| Today | One column for each exchange, like beside like. An index that covers several exchanges has one figure | The two differ mostly in small companies, and it shows here |
| All indices | Grouped by exchange, each against its own average. India VIX has no average and no colour | |
| Sectors, scans, biggest moves | Companies, each counted once. "Only on BSE" is said where it is so. A scan can be kept to one exchange | The same company twice is not two ideas |
| Names of the markets | At the top right, from the second market on. It opens on the one you looked at last | Nothing to choose with one |

**One company, one row**, everywhere: search, scans, lists. Its page shows the listing you own. If you own none: the one where more is traded. The price on the other exchange is under Numbers.

**With a second market** the rest of the app follows these rules:

- Totals in Mine are in rupees. A price, a stop and a target stay in the money of their market, because that is what you type at the broker.
- Each thing is compared with the index of its own market, in rupees. All your money stays against the Nifty 500.
- Times are yours: "opens 20:00". Every market has its own holidays and its own day in the heading.
- To do is one list for all markets, by what is due first.
- What a market does not have (rules for trades, scans, tax) is absent, not empty.

A market is **one entry in the config**: name, money, hours and holidays, exchanges with their main index, all indices, the yardstick, the index for the mood if there is one, sectors. The page reads only this, so a new market needs an entry and a source of prices, and no new screen.

### What was taken out, and why

| Gone | Reason |
| --- | --- |
| "Hold" on every row | A word on every row is not read. Silence means hold |
| Paper trades in Mine | They are not your money. They live in Strategies |
| The bar on a stock's page | A page about one stock is not the place to hear about another |
| Against Nifty, Value, Today switch | Value is on the row, today is on the page. One view, nothing to set |
| Tabs inside Market | Everything in them is one row away |
| Sparklines of the price | The gap says more in the same space |

## 4. Every tap

| Tap | Goes to | Why |
| --- | --- | --- |
| A tab | That list, where you left it. Again: to the top | |
| A row | Its page. A trade under its stop opens At a stop | The decision, not the description |
| "Your trades cost ₹11,000 of that" | Your decisions | "Because of what?" is the next question |
| An index at the top of Market | Draws it, in the same place | To compare two, only the line should change |
| A market's name | Its page, at the same height | |
| The bar | To do, as a sheet over the list | You keep your place |
| A thing in To do | The screen where it is decided | Only the first is open, with the one dark button |
| Look first | At a stop | It is the dark button, so reading comes before recording |
| I sold it, I bought it | The form, filled in from the plan | You type only what differed |
| Keep it, and write why | One field, then back. It returns in To do next day | Allowed, never silent |
| Ask me again tomorrow | Back to Watching; in To do after the next close | Waiting costs a tap, not a memory |
| What if I sell? | Tax, charges, what is left | Looking is free, so it is the first of the two |
| The chart | Press and hold: that day's figures for both lines | Nothing to see until asked |
| Full chart | Candles, all ranges and indicators, sideways too | For those minutes you really want it |
| Arrows up and down, or a swipe sideways off the chart | The next in the same order as the list | |
| Settings | Accounts, risk and limits, tax; questions, yardstick, light or dark; prices, devices, backup | Your money first, the machinery last. Each row already says its state, so most visits need no second tap |
| A scan in Market | Its matches, best first | The past result stands above the list, before a name can tempt you |
| Change the rules | The scan as sentences. A value opens its choices | You can read it aloud and hear whether it makes sense |
| Test on past prices | The idea's page, against the Nifty 500 | The same page as any strategy |
| Buy gold and silver | This week's amounts, and where each stands in your range | |
| A split to confirm | Before and after, side by side | The worth does not change, and the table shows it |

The dark button follows the evidence, never a habit:

- Before buying: if such plans beat the index on past prices and the limits allow it, the dark button is "I bought it". If not, it is "Ask me again tomorrow". Buying is never blocked.
- On a page that says hold or wait: no dark button.
- Selling at a stop needs fewer taps than buying.
- The extra questions before buying can be turned off in Settings. The past result cannot.

Deleting and cancelling never ask "Are you sure?". They happen, with Undo for 8 seconds. The one exception is erasing everything on the device.

## 5. What needs you

- One line, the most urgent first: a stop, a split to confirm, an open entry, a target, something weekly, an account to check.
- Red for a stop that was hit. Dark for the rest. Nothing due: no bar, and Mine says "Nothing needs you today."
- Later, what the app does by itself stands under "The app is doing", each with Cancel on its page.

## 6. Colour

Meaning first. A colour that means nothing is not used.

The scheme is **Sky**, chosen on 1 Jan 2027 over grey-green, Plain, Plum, Blush and Night.

| Name | Light | Dark | Means | Never |
| --- | --- | --- | --- | --- |
| page | `#fbfcfd` | `#0f161d` | The page; the chosen option under a chart | |
| chart | `#e0eaf3` | `#182330` | The top of a screen, and behind charts | Cards |
| soft | `#ebf1f6` | `#1f2c3a` | Quiet buttons, boxes, the chosen row | |
| line | `#d5dfe8` | `#2a3948` | Between facts | Around boxes |
| under | `#d0dde8` | `#121b25` | Below a stop, on the chart | |
| ink | `#14212e` | `#e5edf4` | Text, your line, the dark button | |
| quiet | `#4a5967` | `#a0b0bf` | What you may skip | Anything you must read |
| ahead | `#1d5c94` | `#85bdf0` | Ahead of the yardstick; a check passed; a rise | Buttons, links |
| behind | `#8c4c12` | `#eeb072` | Behind it; a check failed; a fall | |
| ahead, fill | `#9cc6ea` | `#35699a` | The gap; volume on a rise; the range you chose | Text |
| behind, fill | `#f3c898` | `#9c6731` | The gap; volume on a fall | Text |
| yard | `#687a8b` | `#7d90a2` | The yardstick; edges of fields | Small text |
| stop | `#b8322a` | `#ae332b` | A stop was hit. White text on it | Everything else, losses too |
| stop, as text | `#b8322a` | `#f2968a` | The time by which to sell | |

- **Why a pale blue-grey:** quiet enough to look at daily. The first bright blue tired the eyes, so the strong blue is kept for what is ahead and never fills a screen.
- **Why blue and orange:** the pair most colour-blind people can still tell apart. They also always come with a sign.
- **Why not red for behind:** prices fall on many ordinary days. If those look like alarms, the real alarm is not seen.
- **Blue is not a link here.** What can be tapped is a row, a button or underlined ink, so that blue keeps one meaning.
- **Contrast, measured on page, chart and soft:** text is at least 4.8 to 1, `yard` at least 3.6 to 1, and white on `stop` at least 5.9 to 1, in light and dark.
- Dark follows the phone. It is a dark blue-grey, not black, so that the chart area still stands apart. The dark button becomes a light one.

## 7. Type

**Anek Latin**, by Ek Type in Mumbai. Measured against Onest, Hind, Figtree, Instrument Sans and Mukta on 1 Jan 2027: it has its own ₹ (Onest and Instrument Sans do not), figures of one width for columns (Hind does not), it is narrow, so ₹11,13,246 fits at 42, and it has sister fonts in Devanagari and other Indian scripts if the app ever needs them. Host the file with the app, weights 400 and 600, so that it also works offline.

| Size / line | Weight | For |
| --- | --- | --- |
| 42 / 44 | 600 | One number a screen: the first answer |
| 28 / 32 | 600 | What to do, and the title of a deciding screen |
| 21 / 28 | 400 | The sentence. 600 for headings |
| 17 / 24 | 400 | Everything you read. 600 for names and figures |
| 15 / 20 | 400 | What you check: dates, units, labels |

- No other sizes, no third weight, no italics, no capitals for style. Nothing under 15.
- Figures of one width (`tabular-nums`) only in columns. In sentences they leave holes.
- Numbers the Indian way: ₹11,13,246. A real minus (−). Percent with one decimal for a comparison, two for a day's change. Rupees without paise from ₹1,000 up in totals; prices always with paise.
- A sentence rounds (about ₹16,000), because it is for meaning. The exact figure is under Numbers.

## 8. Space and shape

- Steps of 4: 4, 8, 12, 16, 24, 32. The edge of the screen is 20, so that text lines up with the large number.
- 24 above a heading and 4 below: it belongs to what follows.
- One corner, 12, for what can be tapped or holds something. Charts, bars and the top area have none: they are not things you can press. A row has no box either; the whole row is the target.
- No shadows. The To do sheet is the one thing that lies over another, and its rounded top says so.
- Rows at least 60 high, buttons 52, every other target at least 44.
- Lines only between facts of one group. Otherwise space divides.

## 9. Parts

| Part | Rules |
| --- | --- |
| The gap | Your line 3 thick, the yardstick 2. Names and values stand above the chart, in the order of importance. No grid, no axis: press and hold for figures. From edge to edge, because time does not stop at a margin |
| Small gap | 72 by 32. Flat line: the yardstick. Scaled to itself, so it shows shape, and the number shows size. Dotted: paper |
| Row | Name; second line; small gap; number. The second line is dark when there is something to do, else quiet with the value. No arrow: every row opens. An arrow only where a row leads to another list |
| Candles | Hollow rose, filled fell, so they read without colour. Stop solid with a darker area below; target dotted |
| Check | Tick or cross, what, and its figure |
| Bars from a middle line | For what helped and hurt. Same scale for all in the group |
| Dark button | One a screen at most |
| Choice under a chart | 2 to 5, one always on. Kept per kind of page |
| Field | Label above, always visible. Edge 2 thick in `yard`; `ink` when typing. The number keyboard for numbers |
| Icon | 24, lines 2 thick, round ends. Only search, settings, back, arrows, tick and cross |

- **A quiet button on a quiet box** takes the colour of the page, or it would not be seen.
- **Lines of indicators** are olive, teal, violet, grey or pink: never blue, orange or red, which have a meaning.

## 10. Words

- Short, plain, to you. "You made about ₹16,000 less", not "Underperformance of 1.6%".
- The verb first when there is something to do: "Sell Larsen & Toubro".
- No praise and no blame. "Keeping to the plan made ₹6,240", not "Well done".
- Say what is not known: "12 trades are still too few to be sure."
- A button says what happened or what will: "I sold it", "Save". Never "OK" or "Submit".
- Once per list or strategy page: suggestions come from fixed rules and are not advice.

## 11. When something is missing

| State | What is shown |
| --- | --- |
| Stored data, new on its way | The stored page at once, with its day. Values change in place, without a flash |
| Nothing stored yet | Grey shapes of the same heights. No spinner, no movement |
| No connection | The stored page. The day becomes "No connection, prices of Thu 24 Dec" |
| Prices late | "Wednesday's prices. Thursday's are late; the app tries again at 20:00" |
| Live prices | The day becomes "live 11:42" |
| Nothing owned yet | The sentence says what you will get; one dark button, "Add what you own" |
| Nothing watched | The same, with "Find something" |
| An input is missing | What is left out, and a link to add it |
| Not saved | "Not saved. Your entry is still here." and Try again |
| Demo prices | "Demo prices" in place of the day, on every screen. No bar |
| A name too long | One line, cut with …; the page has it in full |

## 12. Movement

- A page comes from the right in 200 ms and goes back the way it came; the sheet rises from the bar. That shows where things are. Nothing else moves.
- Lines are not drawn in, numbers do not count up: waiting for a number is not a pleasure.
- With reduced motion set, screens change at once.
- A light tap of the phone when something is saved. Never for a price.

## 13. Everyone's eyes and hands

- Every gap and chart has its meaning in words for a screen reader, the same sentence as on the screen.
- Text grows with the phone's setting up to 200%. At large sizes the small gap leaves the row before the words are cut.
- Everything a swipe does, a button does too.
- On a keyboard: `/` searches, the arrows move through the list, Enter opens, Escape closes. The focus ring is 2 thick in `ink`.

## 14. Desktop, from 1,024 wide

List, page and To do side by side: 372, the rest, 308. The same parts in the same order; nothing exists only on a desktop. The list keeps its place while you go through it. The bar is gone, since To do is always in view. From 700 to 1,023: list and page, with the bar.

## 15. What this needs from the app

| Need | State |
| --- | --- |
| Daily value of the holdings, and the same money in the Nifty 500 | Built (`domain/compare.ts`), and on Mine. Older prices are read when the time asked for starts before the published year |
| Holdings as they were on 1 January | Built, as "left alone" in the same sums |
| A sentence when buying; whether the plan was kept when selling | The journal has notes. "Plan kept" can be worked out from the stop, the targets and the sale |
| Price you wait for, on a watched stock | Exists for stocks with a setup. Your own price does not |
| What an ETF is worth; its yearly cost | Samples of the first saved. No source for the second |
| One row for a company on NSE and BSE | They are two instruments joined by their ISIN. Scans can already count them once; search and lists do not |
| Sectors by company, over both exchanges | The sector of 869 companies is known |
| A market as one entry | Indices are in the config already. Exchanges, hours and money are fixed to India in the code |
| Mutual funds, paper trading, automatic orders | Later phases. Their rows and sections are absent until then, not greyed out |

## 16. The screens behind the lists

| Screen | Rule | Why |
| --- | --- | --- |
| A long-term stock | Advice carries its date: "Trim 24 of your 90, from 28 January" | Waiting may be worth money; the tax now and then stand below it |
| What if I sell | Now and after the long-term day, side by side. Nothing is saved. The dark button is the cheaper of the two | Looking must be free of risk. It also says that the price can move more than the tax saved |
| Long-term day | The day after the 12 months are full: bought on 27 January, long-term from 28 January | The law says "more than" 12 months; `domain/portfolio.ts` counts it so |
| Full chart | The day's figures in one line on top. Each indicator is a chip with its value; tap to change or remove | No legend to match with colours |
| A scan's result | How many match, how such plans did in the past, then the list | |
| Your own scan | Shows how many match while you change it, and how many without the last rule | You see which rule does the work |
| A past test | The advice first. Checks on the test itself: enough trades, costs, companies that are gone, years kept aside. Failed ideas stay | So that luck is not taken for skill, nor tested twice |
| Gold and silver | A point on a line with your range; the amounts; your own reason for holding them | |
| Accounts | Those to check first, with "Nothing changed" as one tap | The usual answer must be the quickest |
| Importing | Only what changes, before and after. Unclear lines ask. What is missing from the list is kept | An import must never delete in silence |
| Tax | This year so far, what is still free, what becomes long-term soon. Says what it leaves out | |
| Risk and limits | Each limit with where you stand. **Loosening starts tomorrow, tightening now** | Limits are loosened in the heat |
| Prices and data | Sources, then when each last worked | Opened only when something looks wrong |
| First opening | An example gap, faded and labelled, and three ways to add. The market can be seen without adding | Show what you get before asking for work |
| Sign-in | One field, number keyboard open, goes on by itself at the sixth digit | |

## 17. Not drawn

The list of jobs, every sale with its purchase, choosing an indicator, saved layouts, devices, backup, and the other desktop pages. They are plain lists and forms made of the parts above, so they need no new decisions.

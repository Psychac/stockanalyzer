# For you: decisions and manual checks

Everything that waits for you is in this file: decisions to make, and checks that need the real accounts. It grows as each step is built.

## Decisions waiting for you

Each has a recommendation, which is what gets built if you do not say otherwise. Write your answer next to it, or say it in the chat. Once settled, a decision moves to [decisions.md](decisions.md).

Nothing open. Settled on 25 Dec 2026 and recorded in [decisions.md](decisions.md): the look (D1), light and dark (D2), the Shortlist's groups and notes (D3). The final style is in [design/README.md](design/README.md).

# Manual checks

Work from the top; tick a box when what you see matches. If something does not, note what you saw next to it.

Never write a password, token or account number in this file: the repository is public.

## 1. Set up (once)

- [X] **Create the private database.** At [turso.tech](https://turso.tech), make a free account and one database, in Mumbai or the nearest region offered. Create a token for it that can read and write.
- [X] **Add it to Vercel.** Project → Settings → Environment Variables: `TURSO_DATABASE_URL` (starts with `libsql://`) and `TURSO_AUTH_TOKEN`, for Production and Preview.
- [X] **Check the others are there for Preview too:** `APP_PASSWORD`, `CRON_SECRET`, `BLOB_READ_WRITE_TOKEN`.
- [X] **Redeploy** the `advofin-phase-0` branch, so it picks the variables up, and open its preview address.

A preview that has the same variables uses your real database and your real published market data. That is fine for these checks, but it is not a sandbox.

## 2. On the preview, before merging to `main`

### Deployment

- [ ] Vercel's build finishes with no error. *(The functions now use code from `src/`, which has only been tried in plain Node, not on Vercel.)*
- [ ] Markets shows index levels and market data with the date of the last trading day.

### Sign-in and sharing (step 4)

Before you start, note the Risk and sizing values in the live app. A preview has its own address, so it cannot see them, and whatever you save here becomes the shared config for the live app too.

- [ ] More → **Your devices**: after signing in it says "Up to date". "Not set up" means the Turso variables are missing.
- [ ] Sign in on a second device. Stocks starred on either one show on both. *(It starts empty: what the live app has stored on a device is not visible here. That move is checked in part 3.)*
- [ ] Star a stock on the phone, then open the app on the laptop: it is there within a minute.
- [ ] Turn on flight mode, change a note, turn it off again: the note reaches the other device.
- [ ] On a stock you follow, type a note and press **Save**: it says Saved. Type more and leave the page without saving: it is kept too.
- [ ] More → **Scanners and market**: change a value and Save. A new version, saying what changed, appears under Earlier versions.
- [ ] Under Stocks in the app, make the second value larger than the first and Save: it is refused, at the field.
- [ ] **Restore** the earlier version: its values are back. *(This includes Risk and sizing.)*
- [ ] Change **Risk and sizing** and Save: the trade plan on a chart uses the new numbers, on both devices.

### Jobs (step 5)

- [ ] More → **Data and jobs** → **Update now**. It finishes with "Added … days" or "Nothing new", and the run appears under Latest runs as Done.
- [ ] Press **Update now** again straight away: it says the last one finished a short while ago.
- [ ] **Refresh company info** finishes as Done. *(This is the first real run against Upstox since the data sources were reorganised.)*
- [ ] Open Data and jobs on a second device while a job runs: it shows as Running, with its progress.
- [ ] Any warning under a run makes sense to you. "Indices behind" is normal in the evening and should be gone the next morning.
- [ ] Optional, about 6 minutes: **Rebuild all**. The run continues by itself until Done, and the app keeps showing the old data meanwhile.

### Brokers (step 3 reorganised these)

- [ ] **FYERS**: More → Price source → FYERS, log in. The app returns to Price source. In market hours the top line says the prices are live and prices change about once a minute.
- [ ] **ICICI Breeze**: log in, press **Run test**. Every stage passes; in market hours prices move by themselves.
- [ ] Switch quickly between End-of-day, FYERS and Breeze: the prices always belong to the source that is selected.

### Screens (step 6)

Checked here in a desktop browser at phone and laptop sizes, with demo and real end-of-day prices. A real phone is still needed for:

- [ ] Every page in light and in dark: text is easy to read, and nothing sits under the notch or the bottom bar.
- [ ] Changing the phone between light and dark changes the app, including an open chart. More → **Appearance** can fix it to one.
- [ ] Scrolling is smooth on Markets and on a stock page, and a chart can be dragged and zoomed without the page moving.
- [ ] The phone's own Back button: from a stock to the list, at the place you left it.
- [ ] Your groups and notes: tap a group on Markets to filter; change the group and note on the stock's page.
- [ ] Add it to the home screen: the name is Advofin and the icon is the new "A". An app installed earlier may keep the old name and icon until it is removed and added again. **Export a backup before removing it.**
- [ ] The plan sentence on a stock you know matches its numbers under "All the numbers".
- [ ] Biggest moves on 24 Dec 2026 shows SBCL at -66.9%. Is that a demerger or split, not a real fall? *(Prices are adjusted using the exchange's own previous close, which misses some of these. Phase 2 checks them against the exchange's list.)*

### Security policy (step 7)

The browser now blocks anything the app is not meant to load. Tried here on the production build with no violations; the preview is the first real deployment that has it.

- [ ] On a laptop, open the preview with the browser's console showing (F12). Go through Markets, a stock, a 5m chart, Swing and More: no red line mentions "Content Security Policy". *(Vercel's own comment toolbar, `vercel.live`, may be blocked on previews. That is fine: it is not part of the app.)*
- [ ] The same while logged in to FYERS, and to ICICI Breeze with **Run test**, in market hours. Their live connections could not be tried here with a real login.

### Charts

- [ ] A stock's 5m and 1h charts load. *(They come from Upstox, which could not be reached from the development network.)*
- [ ] An index chart does too, for example Nifty 50 and Sensex.
- [ ] More → Backup and restore: export a file, then import it again. The counts match.

## 3. After merging to `main`

- [ ] An old bookmark, for example one ending in `#/shortlist`, opens Markets.
- [ ] The live app shows what you had before: starred stocks, notes and your own scanners. Do this on each device you used. If an installed app still looks old, close and reopen it once.
- [ ] More → **Risk and sizing** has the values you want. If you saved any config on the preview, that version is in use now, not what this device had before: enter your own values and Save.
- [ ] **The next trading day after about 21:00 IST**: Latest runs has a "nightly" run that is Done. Vercel only runs the schedule for the live app, so this cannot be checked earlier.
- [ ] Vercel → Settings → Cron Jobs shows one job, `/api/jobs?nightly=1`.

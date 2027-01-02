# Advofin

Personal, mobile-first investing app for Indian markets. It only suggests and never places orders. This page is about running it; everything else is in [`../docs`](../docs/README.md).

```bash
npm install
npm run dev       # http://localhost:5173
npm test          # all unit tests
npm run lint      # oxlint
npm run build     # type-check, then the production build
npm run preview   # serve the build, to try installing it and working offline
```

It needs Node 22 or later.

## On your computer

- **Market data.** `npm run dev` has none of its own. Copy [`.env.example`](.env.example) to `.env` and set `MARKET_DATA_ORIGIN` to a deployment you control; dev then reads `/api/data` and signs in there. Passwords typed in dev go to that address. There is no default.
- **Without a deployment**, choose More → Price source → **Demo**: 50 stocks with made-up prices.
- **Private data** goes to a SQLite file in `.data/`, never to the real database. There is no sign-in, so use made-up holdings.

## Deploy on Vercel

Do these in order. Everything fits the free plans.

1. **Project.** Import the repository and set **Root Directory** to `app`. `vercel.json` does the rest.
2. **Market data files.** Under Storage, create a public **Blob** store and connect it.
3. **Private database.** At [turso.tech](https://turso.tech), make a database in or near Mumbai, and a token that can read and write. Without it nothing is shared between devices.
4. **Environment variables.** Add the ones below, then deploy again.
5. **First data.** Open the app, sign in under More → Your devices, then press **Update now** under More → Data and jobs. It goes on by itself until a year of prices is there, about six minutes. After that it runs every evening at about 20:00 IST.
6. **Older years**, if you want them: **Get older prices** on the same page, an hour or two.

| Variable | Needed for | What it is |
| --- | --- | --- |
| `BLOB_READ_WRITE_TOKEN` | Market data | Added by Vercel with the Blob store |
| `APP_PASSWORD` | Signing in | The one password of this deployment. Make it long and random. Changing it signs every device out |
| `CRON_SECRET` | The nightly run | Long and random. Vercel sends it with the schedule |
| `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` | Sharing between devices | From Turso. The address starts with `libsql://` |
| `TOTP_SECRET` | Holdings and the journal | The key of the 6-digit code, see below |
| `BREEZE_SECRET_KEY` | Importing ICICI holdings | See below. Ignored without `TOTP_SECRET` |
| `VITE_BREEZE_APP_KEY` | Optional | Fills in the Breeze app key. It ends up in the page, where anyone can read it; it is not a login by itself |

**This repository is public.** Secrets belong in Vercel's settings, or in `app/.env` and `.env.local`, which git ignores. Never in code, a document or a chat.

## The 6-digit code

Holdings and trades are only kept on a deployment that also asks for the code of an authenticator app.

1. Run `npm run code-secret` on your own computer. It prints a key.
2. In your authenticator app, add an account by hand with that key.
3. Add the key to Vercel as `TOTP_SECRET` and deploy again. Every device has to sign in again.

If you lose the authenticator, put a new key in Vercel.

## Connect a broker

A broker adds live NSE prices. It is optional: without one, prices update once a day. Logins last a day.

### ICICI Breeze

1. In ICICI's API portal, set the redirect URL to `https://<your-deployment>/api/breeze/callback` (in dev, `http://localhost:5173/api/breeze/callback`).
2. In the app, open More → Price source → **ICICI Breeze**, enter the app key and log in.
3. Press **Run test**. It checks each stage and says what is wrong.

If ICICI does not bring you back to the app, copy the value after `apisession=` from the address bar into "Or paste the session code".

Breeze needs this project's functions, so it works in dev and on Vercel, not on a plain static host.

### Importing holdings from ICICI Direct

ICICI only gives holdings and trades to requests signed with the secret key of your Breeze app. That key could also sign orders, so it stays on the server, which uses it for three requests that only read: holdings, their cost, and your trades.

1. Turn on the 6-digit code.
2. Add `BREEZE_SECRET_KEY` to Vercel, mark it as sensitive, and deploy again.
3. Log in to Breeze, then Portfolio → **Import from ICICI Direct**.

If the key may have leaked, make a new one at ICICI. The import does not work in dev.

### FYERS

Not tried with a real account yet. It needs no server: the browser talks to FYERS directly.

1. In the FYERS API dashboard, create an *individual* app with the **Market Data** permission only, so that a leaked secret cannot place orders.
2. Register the redirect URL shown under More → Price source → **FYERS**.
3. Enter the App ID and secret there and connect.

## Where things are

| Path | Holds |
| --- | --- |
| `src/domain` | Indicators, scanners, strategies, rules, tax and the rest of the logic. No React, no network |
| `src/providers` | Price sources: demo, FYERS, Breeze |
| `src/market` | Reading the shared market data |
| `src/config` | Every tunable value, its limits and its default |
| `src/db` | Storage on the device, backup |
| `src/stores` | App state, one small store per area |
| `src/ui` | Pages and components |
| `api` | Vercel functions. `api/_lib` has the shared code, the jobs and the data sources |
| `vite` | Plugins for dev: registry indexes, Breeze relay, private data |

How they fit together is in [Architecture](../docs/spec/02-architecture.md).

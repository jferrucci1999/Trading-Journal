# Trading Journal App (v2.0)

Personal trading journal with morning check-ins, analytics, weekly/monthly recaps, earnings calendar, and trade tracking.

## Latest Features

✅ Morning Check-in (sleep, energy, focus, mood, stress, caffeine, meditation)
✅ Journal Entry (P&L, reflection, tags)
✅ Weekly & Monthly Recaps (with P&L, stats, journal entries, navigation)
✅ Calendar View (navigate dates)
✅ Analytics Dashboard
✅ Trade Log (IB .tlg import)
✅ Earnings Calendar
✅ Economic Calendar (mockup)
✅ Local data persistence (browser storage)

## Quick Start

```bash
npm install
npm run dev
# Visit http://localhost:3000
```

## Deploy to Vercel

1. Push to GitHub: `git push origin main`
2. Go to https://vercel.com/new
3. Import your GitHub repo
4. Click "Deploy"
5. Your app is live!

## Data Storage

Entries save to your account in Supabase (table `journal_records`), so signing in from
any browser shows the same journal. Chart images go to the Supabase Storage bucket
`screenshots`. Use **Export** in the sidebar for a backup.

### Playbook

- Each trade on the Journal page can have a play, charts, notes and Claude's feedback. They are stored on the day's entry (`tradeNotes`, `screenshots[].tradeKey`); press **Save Entry** to keep them.
- The Playbook page shows trades, win rate and P&L per play. The play list is stored as `config:playbook`.
- Charts are shrunk in the browser before upload (longest side 2560px).

### Automatic charts

Each stock trade gets a 1-minute chart with volume, 9 EMA, 20 EMA, VWAP and your fills.
Prices come from Alpaca's market data API. Its free plan runs 15 minutes behind.

1. Create a free Alpaca account and generate an API key.
2. In the Vercel project's environment variables, add `ALPACA_KEY_ID` and `ALPACA_SECRET_KEY`. Never commit them.
3. Redeploy.

VWAP starts at the first premarket bar of the day. EMAs carry over from earlier days.
Math: `lib/chart.js`. Server route: `pages/api/bars.js`.

### Same-day trades from IBKR

The journal pulls today's fills when you open it or come back to it, and from **Get today's trades** in the sidebar.
A `.tlg` imported later replaces that day's synced fills; notes, plays and charts stay with their trades.

1. In IBKR Client Portal, open **Performance & Reports > Flex Queries** and create a **Trade Confirmation Flex Query**: Execution only, select all fields, format **XML**, period **Today**.
2. Turn on **Flex Web Service** on the same page and generate a token. Leave the IP address blank. Tokens expire after at most a year.
3. In Vercel, add `IBKR_FLEX_TOKEN`, `IBKR_FLEX_QUERY_ID` and `JOURNAL_OWNER_EMAIL` (the email you sign in to the journal with). Only that account can read the trades.
4. Redeploy.

To fill in missed days and price positions opened earlier, also create an **Activity Flex Query**:
sections **Trades** (Execution only, all fields) and **Open Positions** (all fields; Summary is enough), format **XML**, period **Last 30 Calendar Days**.
Add its ID in Vercel as `IBKR_HISTORY_QUERY_ID`. The journal asks for it once a day.

Code: `lib/flex.js`, `pages/api/ibkr.js`.

### Playbook code

- Logic: `lib/playbook.js`. Tests: `node --test lib/playbook.test.mjs`.

### Trade import & P&L (.tlg)

- Import one or more Interactive Brokers `.tlg` files from the sidebar. Import them in any order; re-importing a file is safe.
- **P&L uses a running average cost, like IBKR's on-screen P&L**, with raw trade prices (no wash-sale adjustments). The `.tlg` *Proceeds* column is not profit and loss (it is positive for buys and negative for sells), so it is never summed directly.
- **Day trades vs. swings.** A round trip opened and closed the same day is a *day trade*. Closing a position carried in from an earlier day is a *swing*. The cost basis for carried positions comes from the open-positions section of the previous day's file, which is why each import also stores that snapshot. A day's P&L is day + swing; the split is shown in the journal, the trades view and the analytics filter.
- A close of a position opened before your earliest imported file has no cost basis. It is listed and excluded from P&L until you import the earlier day.
- Auto-filled day P&L is refreshed on every import. A P&L you type in by hand is never overwritten.
- Engine: `lib/pnl.js`. Tests: `node --test lib/pnl.test.mjs`.

## Features

### Morning Check-in
- 6 metric sliders (sleep, energy, focus, mood, stress, caffeine)
- Meditation checkbox
- Today's Intention & Focus textarea

### Journal Entry
- P&L tracking
- Reflection notes
- Mood tags
- Screenshots

### Weekly & Monthly Recaps
- Navigate to any week/month
- View average metrics (sleep, energy, focus, mood, stress)
- See meditation count
- Total P&L for the period
- Write weekly/monthly journal entries
- Each week/month has separate entries

### Analytics
- Comprehensive trading stats
- P&L tracking
- Performance metrics

## Mobile

Add to home screen:
- **iOS:** Share → "Add to Home Screen"
- **Android:** Menu → "Install app"

## Commands

```bash
npm run dev       # Local development
npm run build     # Production build
npm start         # Start production server
```

---

Built with React, Next.js, Lucide Icons

# TradeLedger

Minimal, mobile-friendly trade calculation and OCR screenshot tracking web app built with React, Vite, Express, Gemini Vision OCR, and **MongoDB Atlas**. Ready for manual GitHub push and **Vercel** deployment.

## Features

- **Screenshot OCR Auto-Save** — Paste (`Ctrl+V` / `Cmd+V`), drag & drop, or upload Exness / MT4 / MT5 screenshots to extract every trade row and automatically save them to the database with ticket ID deduplication.
- **Overview Analytics** — Net P/L, Win Rate, Profit Factor, Expectancy, Max Drawdown, interactive Equity Curve, Daily P/L chart, and Symbol Performance table.
- **Full Trade Journal** — Search, filter, sort, manually log, edit, delete, and export CSV (with formula-injection protection).
- **Trade & Risk Calculator** — Exact lot size, risk amount, reward/R:R, pip value, P/L simulator, and margin calculator supporting both **Standard (`USD`)** and **Exness Standard Cent (`USC`)** accounts.
- **Dual Theme** — Refined Dark Obsidian and Alabaster Light modes with tabular numerals.

## Local Setup

```bash
npm install
cp .env.example .env
# Add your GEMINI_API_KEY and MONGODB_URI in .env
npm run dev
```

When `MONGODB_URI` is not set locally, the backend gracefully stores data in `data/tradeledger.json` (git-ignored) so you can develop immediately.

## MongoDB Atlas + GitHub + Vercel Deployment

1. **MongoDB Atlas**
   - Create a free M0 cluster at [cloud.mongodb.com](https://cloud.mongodb.com).
   - Create a Database User (username + password) and save the credentials.
   - Under **Network Access**, allow access from `0.0.0.0/0` (required for Vercel serverless IPs).
   - Copy your connection string (`mongodb+srv://<user>:<pass>@<cluster>.mongodb.net/?retryWrites=true&w=majority`).

2. **Manual GitHub Push**
   ```bash
   git init
   git add .
   git commit -m "Initial TradeLedger release"
   git branch -M main
   git remote add origin https://github.com/<your-username>/<your-repo>.git
   git push -u origin main
   ```

3. **Vercel Deployment**
   - Import the GitHub repository in [vercel.com/new](https://vercel.com/new).
   - `vercel.json` is pre-configured to build `dist/` and route `/api/*` to `/api/index.ts`.
   - Add these **Environment Variables** in Vercel Project Settings:
     - `MONGODB_URI` — your MongoDB Atlas connection string
     - `MONGODB_DB_NAME` — `tradeledger` (or your preferred database name)
     - `GEMINI_API_KEY` — your Gemini API key for screenshot OCR
   - Click **Deploy**.

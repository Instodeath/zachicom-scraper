# GreenLead

Node + React landscaping lead intelligence (part of [zachicom-scraper](../README.md)).

## Requirements

- Node.js **22.5+**
- `GOOGLE_PLACES_API_KEY` in `.env`

## Setup

```bash
npm install
cp .env.example .env
npm run dev
```

Open **http://localhost:3847**

## Tabs

- **Search & Scrape** — city/state, state sweep, ZIP territory
- **Live Run** — progress bar + leads streaming during jobs
- **All Leads** — filters, stats, full detail drawer, exports
- **Rivals** — competitor software catalog
- **Map** — geocoded leads
- **Settings** — API health

## Scripts

| Command | Purpose |
|---------|---------|
| `npm run dev` | Dev server (port 3847) |
| `npm run build` | Build UI bundle |
| `npm start` | Production |
| `npm run verify` | Integration checks |
| `npm run kill-port` | Free port 3847 |

## Env (common)

```env
GOOGLE_PLACES_API_KEY=
SCRAPEGRAPH_MODE=cheerio
PORT=3847
SKIP_EXISTING_LEADS=true
```

Optional: `SCRAPE_MAX_PAGES`, `WEBHOOK_URL`, Google Docs OAuth (see `npm run setup:google-docs`).

## Relation to Zachicom Python app

The parent repo’s Python scraper (`main.py`, `dashboard.py`) uses Yelp + Google and CSV logging. GreenLead is a separate Node implementation with the same *sales* goals but different architecture (job queue, SQLite, React UI). Use whichever fits your workflow; they do not share a database file.

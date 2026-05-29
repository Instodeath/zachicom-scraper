## Summary

Adds **GreenLead** — a full Node.js + React lead intelligence app — in the `greenlead/` folder, alongside the existing Python Zachicom scraper.

- **Original Python app** (repo root): unchanged — `main.py`, `dashboard.py`, Yelp + Google CSV pipeline
- **GreenLead** (`greenlead/`): Google Places deep search, background jobs, live streaming results, rival software detection, state/ZIP sweep, maps, exports

## What's included

| Feature | Description |
|---------|-------------|
| Live Run tab | Progress bar + leads stream while jobs run |
| All Leads tab | Filters, stat cards, sortable table, detail drawer |
| Search & Scrape | City/state, state sweep, territory ZIPs |
| Rivals | Competitor software catalog + per-lead scan |
| Jobs | Queued scrape, rival scan, dedupe, import |

## Setup (GreenLead)

```bash
cd greenlead
npm install
cp .env.example .env
# GOOGLE_PLACES_API_KEY=...
npm run dev
# http://localhost:3847
```

## Notes for maintainers

- GreenLead does **not** replace the Python scraper; both can coexist
- Requires **Node 22.5+** for `greenlead/` only
- Database and `.env` are gitignored under `greenlead/data/`

## Test plan

- [ ] `cd greenlead && npm install && npm run build`
- [ ] `npm run dev` — UI loads on port 3847
- [ ] Run a city scrape with valid `GOOGLE_PLACES_API_KEY`
- [ ] Confirm Python `main.py` / `dashboard.py` still run from repo root

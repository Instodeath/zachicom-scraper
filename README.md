# zachicom-scraper

Landscaping B2B lead discovery — two apps in one repo.

| App | Stack | Folder | Best for |
|-----|--------|--------|----------|
| **Zachicom (original)** | Python, CSV → SQLite, Flask live table | repo root | Yelp + Google, multi-city CSV runs, `CITIES_PER_RUN` |
| **GreenLead** | Node 22+, React UI, SQLite jobs | [`greenlead/`](greenlead/) | City/state/ZIP search, rival scan, live run tab, exports, maps |

GreenLead was built from the same workflow as this repo (Google discovery per area, live table, crew/profit estimates) with a fuller dashboard: separate **Live Run** / **All Leads** tabs, filters, territory & state sweep, and competitor software detection.

## Quick start — Python (original)

```bash
pip install -r requirements.txt
cp .env.example .env
# Add GOOGLE_PLACES_API_KEY (and Yelp if used)
python main.py
```

Live table (while scraper runs):

```bash
python dashboard.py
# http://localhost:5056
```

## Quick start — GreenLead (Node)

```bash
cd greenlead
npm install
cp .env.example .env
# GOOGLE_PLACES_API_KEY=...
# SCRAPEGRAPH_MODE=cheerio
npm run dev
# http://localhost:3847
```

See [greenlead/README.md](greenlead/README.md) for full GreenLead docs.

## Which should I use?

- **Zachicom** — you want the original Yelp + Google Python pipeline and CSV logging.
- **GreenLead** — you want the React app, background jobs, rival battlecards, state/ZIP sweep, Google Docs export, and live streaming results during scrapes.

Both can share the same Google Places API key in `.env`.

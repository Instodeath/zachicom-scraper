# Multi-step plan — Landscaping Lead Scraper

This document is the plan the project follows. Phases 1–5 are implemented in v1; phase 6+ are optional upgrades.

---

## Phase 1 — Foundation (done)

- [x] Local web app (runs on your PC, no cloud required)
- [x] Node.js + Express API on port **3847**
- [x] React UI (Vite) on port **5173** in dev
- [x] SQLite database in `data/leads.db` (all data stays on your machine)

## Phase 2 — Lead data model (done)

Each lead stores:

| Field | Source |
|-------|--------|
| Company name, phone | Google Places |
| Full address | Google Places |
| Employee count (estimate) | Heuristic from reviews + services |
| Monthly revenue / profit (estimate) | Heuristic from crew size + focus |
| Single vs multi crew | Website keywords + employee estimate |
| Residential vs commercial | Website keywords |
| Services | Website keyword scan |
| Website Y/N + URL | Google + fetch |
| Current software | Website text (Jobber, LMN, etc.) |
| Google status, rating, review count | Google Places |
| Owner name, phone, email | Website (when published) |
| Rival automation match | Cross-check vs Rivals tab |

## Phase 3 — Scraper pipeline (done)

1. **Google Places Text Search** — find landscaping businesses by query + city
2. **Website fetch** — parse HTML for services, software, owner hints
3. **Estimator** — employees, revenue, profit, crew/focus type
4. **Rival matcher** — flag leads using competitor products from your Rivals list
5. **Upsert** — update existing leads by `google_place_id` to avoid duplicates

## Phase 4 — Rival companies tab (done)

- CRUD for competitor automation vendors
- Pre-seeded: Jobber, LMN, Aspire, Service Autopilot (edit pricing anytime)
- Auto-link when lead’s detected software matches a rival’s `automation_product`
- Manual notes: services, pricing, strengths/weaknesses

## Phase 5 — GUI (done)

- **Run Scraper** — search form + job history
- **Leads** — sortable table, detail panel, CSV export, re-scrape
- **Rival Companies** — competitor intelligence cards

## Phase 6 — Setup (your action)

1. Install [Node.js](https://nodejs.org/) (you already have v22)
2. Copy `.env.example` → `.env`
3. Add **Google Places API key** (see README)
4. Run `npm install` then `npm run dev`

## Phase 7 — Optional upgrades (future)

- [ ] Bulk scrape by ZIP / radius loop
- [ ] LinkedIn / BBB enrichment for owner names
- [ ] Desktop shortcut (.bat) to open browser
- [ ] Email finder integration (Hunter, etc.) — paid APIs
- [ ] Map view of leads
- [ ] CRM export (HubSpot, Salesforce)

---

## Legal & ethics

- Use **Google Places API** with billing enabled — do not scrape Google HTML directly.
- Respect website `robots.txt` and rate limits; this tool fetches one page per business.
- Employee/profit numbers are **estimates for sales prioritization**, not financial statements.
- Owner contact data must comply with CAN-SPAM / local privacy laws for outreach.

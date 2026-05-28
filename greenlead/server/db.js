import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, existsSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const dataDir = join(__dirname, '..', 'data');
if (!existsSync(dataDir)) mkdirSync(dataDir, { recursive: true });

const db = new DatabaseSync(join(dataDir, 'leads.db'));
db.exec('PRAGMA journal_mode = WAL');
db.exec('PRAGMA foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS leads (
    id TEXT PRIMARY KEY,
    company_name TEXT NOT NULL,
    phone TEXT,
    address_full TEXT,
    city TEXT,
    state TEXT,
    zip TEXT,
    employee_count_estimate INTEGER,
    employee_count_confidence TEXT,
    monthly_revenue_estimate REAL,
    monthly_profit_estimate REAL,
    estimate_notes TEXT,
    crew_type TEXT,
    focus_type TEXT,
    services TEXT,
    has_website INTEGER DEFAULT 0,
    website_url TEXT,
    current_software TEXT,
    google_status TEXT,
    google_rating REAL,
    google_review_count INTEGER,
    google_place_id TEXT,
    google_maps_url TEXT,
    owner_name TEXT,
    owner_phone TEXT,
    owner_email TEXT,
    rival_automation TEXT,
    scrape_source TEXT,
    scrape_status TEXT DEFAULT 'pending',
    scrape_error TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS rivals (
    id TEXT PRIMARY KEY,
    company_name TEXT NOT NULL,
    website_url TEXT,
    automation_product TEXT,
    services_offered TEXT,
    pricing_notes TEXT,
    target_market TEXT,
    strengths TEXT,
    weaknesses TEXT,
    notes TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS lead_rival_links (
    lead_id TEXT NOT NULL,
    rival_id TEXT NOT NULL,
    relationship TEXT,
    notes TEXT,
    PRIMARY KEY (lead_id, rival_id),
    FOREIGN KEY (lead_id) REFERENCES leads(id) ON DELETE CASCADE,
    FOREIGN KEY (rival_id) REFERENCES rivals(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS scrape_jobs (
    id TEXT PRIMARY KEY,
    query TEXT NOT NULL,
    location TEXT,
    status TEXT DEFAULT 'queued',
    leads_found INTEGER DEFAULT 0,
    error TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    completed_at TEXT
  );
`);

const migrations = [
  ['leads', 'lead_score', 'REAL'],
  ['leads', 'sales_status', "TEXT DEFAULT 'new'"],
  ['leads', 'notes', 'TEXT'],
  ['leads', 'rival_confidence', 'TEXT'],
  ['leads', 'rival_manual_override', 'INTEGER'],
  ['leads', 'latitude', 'REAL'],
  ['leads', 'longitude', 'REAL'],
  ['leads', 'review_mentions', 'TEXT'],
  ['lead_rival_links', 'confidence', 'TEXT'],
  ['rivals', 'pricing_scraped_at', 'TEXT'],
  ['rivals', 'battlecard_notes', 'TEXT'],
  ['leads', 'crew_count_estimate', 'INTEGER'],
  ['leads', 'crew_count_confidence', 'TEXT'],
  ['leads', 'crew_count_notes', 'TEXT'],
];
for (const [table, col, type] of migrations) {
  try {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${type}`);
  } catch { /* exists */ }
}
db.exec(`
  CREATE TABLE IF NOT EXISTS background_jobs (
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL,
    status TEXT DEFAULT 'queued',
    progress INTEGER DEFAULT 0,
    total INTEGER DEFAULT 0,
    message TEXT,
    payload TEXT,
    result TEXT,
    error TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    completed_at TEXT
  );
  CREATE UNIQUE INDEX IF NOT EXISTS idx_leads_place_id
    ON leads(google_place_id) WHERE google_place_id IS NOT NULL;
`);

export default db;

import db from './db.js';

const columns = [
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
];

for (const [table, col, type] of columns) {
  try {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${type}`);
  } catch {
    /* exists */
  }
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

  CREATE INDEX IF NOT EXISTS idx_leads_phone ON leads(phone);
  CREATE INDEX IF NOT EXISTS idx_leads_score ON leads(lead_score DESC);
`);

export function runMigrations() {
  /* side effects on import */
}

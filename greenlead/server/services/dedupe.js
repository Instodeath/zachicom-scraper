import db from '../db.js';

export function dedupeLeads() {
  const merged = [];
  const byPhone = new Map();
  const byPlace = new Map();

  const leads = db.prepare('SELECT * FROM leads ORDER BY updated_at DESC').all();

  for (const lead of leads) {
    const phoneKey = normalizePhone(lead.phone);
    const placeKey = lead.google_place_id || null;

    let keeper = lead;

    if (placeKey && byPlace.has(placeKey)) {
      keeper = mergeInto(byPlace.get(placeKey), lead);
      merged.push({ removed: lead.id, kept: keeper.id, reason: 'google_place_id' });
      continue;
    }
    if (phoneKey && byPhone.has(phoneKey)) {
      keeper = mergeInto(byPhone.get(phoneKey), lead);
      merged.push({ removed: lead.id, kept: keeper.id, reason: 'phone' });
      continue;
    }

    if (placeKey) byPlace.set(placeKey, keeper);
    if (phoneKey) byPhone.set(phoneKey, keeper);
  }

  return { mergedCount: merged.length, details: merged };
}

function normalizePhone(p) {
  if (!p) return null;
  const d = p.replace(/\D/g, '');
  return d.length >= 10 ? d.slice(-10) : null;
}

function mergeInto(keeper, duplicate) {
  const fields = [
    'owner_name', 'owner_email', 'owner_phone', 'website_url', 'current_software',
    'rival_automation', 'services', 'notes',
  ];
  const updates = {};
  for (const f of fields) {
    if (!keeper[f] && duplicate[f]) updates[f] = duplicate[f];
  }
  if (Object.keys(updates).length) {
    const sets = Object.keys(updates).map((k) => `${k} = ?`).join(', ');
    db.prepare(`UPDATE leads SET ${sets}, updated_at = datetime('now') WHERE id = ?`).run(
      ...Object.values(updates),
      keeper.id
    );
  }
  db.prepare('DELETE FROM lead_rival_links WHERE lead_id = ?').run(duplicate.id);
  db.prepare(
    `UPDATE OR IGNORE lead_rival_links SET lead_id = ? WHERE lead_id = ?`
  ).run(keeper.id, duplicate.id);
  db.prepare('DELETE FROM leads WHERE id = ?').run(duplicate.id);
  return db.prepare('SELECT * FROM leads WHERE id = ?').get(keeper.id);
}

import { v4 as uuid } from 'uuid';
import * as cheerio from 'cheerio';
import db from '../db.js';
import { RIVAL_CATALOG, detectRivalsInContent, getBattlecard } from './rivalCatalog.js';
import { detectSoftware } from './estimator.js';
import { computeLeadScore } from './leadScore.js';
import { isAllowedByRobots } from './robots.js';
import { rateLimitedFetch } from './rateLimit.js';

const FETCH_TIMEOUT_MS = 10000;
const SCAN_PATHS = ['', '/about', '/contact', '/book', '/booking', '/schedule', '/login', '/portal', '/customer'];

function delay(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function fetchPage(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    if (!(await isAllowedByRobots(url))) return '';
    const res = await rateLimitedFetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36',
        Accept: 'text/html',
      },
      redirect: 'follow',
    });
    if (!res.ok) return '';
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('text/html')) return '';
    return (await res.text()).slice(0, 400_000);
  } catch {
    return '';
  } finally {
    clearTimeout(timer);
  }
}

export async function deepScanWebsiteForRivals(websiteUrl) {
  if (!websiteUrl) return { htmlChunks: [], pagesScanned: 0 };

  let base = websiteUrl.trim();
  if (!/^https?:\/\//i.test(base)) base = `https://${base}`;
  const origin = new URL(base).origin;

  const htmlChunks = [];
  let pagesScanned = 0;

  for (const path of SCAN_PATHS) {
    const url = path ? `${origin}${path}` : base;
    const html = await fetchPage(url);
    if (html) {
      htmlChunks.push({ url, html });
      pagesScanned++;
    }
    await delay(150);
  }

  return { htmlChunks, pagesScanned };
}

function collectEvidence(htmlChunks) {
  const allRivals = [];
  const genericSoftware = new Set();

  for (const { url, html } of htmlChunks) {
    const $ = cheerio.load(html);
    const links = $('a[href], iframe[src], script[src], link[href]')
      .map((_, el) => $(el).attr('href') || $(el).attr('src') || '')
      .get()
      .join('\n');
    const text = $('body').text().replace(/\s+/g, ' ');
    const blob = `${html}\n${links}\n${text}`;

    for (const r of detectRivalsInContent(blob, url)) {
      allRivals.push({ ...r, foundOn: url });
    }
    for (const s of detectSoftware(blob)) {
      genericSoftware.add(s);
    }
  }

  const byProduct = new Map();
  for (const r of allRivals) {
    const key = r.automation_product;
    if (!byProduct.has(key)) {
      byProduct.set(key, { ...r, foundOnPages: [r.foundOn] });
    } else {
      byProduct.get(key).foundOnPages.push(r.foundOn);
    }
  }

  return {
    rivals: [...byProduct.values()],
    allSoftware: [...genericSoftware],
  };
}

function extractPricingFromHtml(html) {
  const prices = html.match(/\$\s?\d{1,4}(?:,\d{3})*(?:\.\d{2})?(?:\s*\/\s*(?:mo|month|user|yr|year))?/gi);
  if (!prices?.length) return null;
  const unique = [...new Set(prices.map((p) => p.trim()))].slice(0, 6);
  return unique.join(', ');
}

async function ensureRivalInDatabase(catalogEntry, refreshPricing = false) {
  let row = db
    .prepare('SELECT * FROM rivals WHERE automation_product = ?')
    .get(catalogEntry.automation_product);

  let pricingNotes = row?.pricing_notes;

  if ((!pricingNotes || refreshPricing) && catalogEntry.pricing_url) {
    const html = await fetchPage(catalogEntry.pricing_url);
    const scraped = extractPricingFromHtml(html);
    if (scraped) pricingNotes = `Auto-scanned: ${scraped}`;
    await delay(300);
  }

  const battle = getBattlecard(catalogEntry.automation_product);

  if (row) {
    db.prepare(`
      UPDATE rivals SET
        company_name = ?,
        website_url = COALESCE(website_url, ?),
        services_offered = COALESCE(services_offered, ?),
        target_market = COALESCE(target_market, ?),
        pricing_notes = COALESCE(?, pricing_notes),
        strengths = COALESCE(strengths, ?),
        weaknesses = COALESCE(weaknesses, ?),
        battlecard_notes = COALESCE(battlecard_notes, ?),
        pricing_scraped_at = CASE WHEN ? IS NOT NULL THEN datetime('now') ELSE pricing_scraped_at END,
        notes = COALESCE(notes, 'Auto-discovered competitor'),
        updated_at = datetime('now')
      WHERE id = ?
    `).run(
      catalogEntry.company_name,
      catalogEntry.website_url,
      catalogEntry.services_offered,
      catalogEntry.target_market,
      pricingNotes,
      battle?.strengths || null,
      battle?.weaknesses || null,
      battle?.your_pitch || null,
      pricingNotes,
      row.id
    );
    return db.prepare('SELECT * FROM rivals WHERE id = ?').get(row.id);
  }

  const id = uuid();
  db.prepare(`
    INSERT INTO rivals (id, company_name, website_url, automation_product, services_offered,
      pricing_notes, target_market, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    catalogEntry.company_name,
    catalogEntry.website_url,
    catalogEntry.automation_product,
    catalogEntry.services_offered,
    pricingNotes || 'Run scan again to fetch pricing from vendor site',
    catalogEntry.target_market,
    'Auto-discovered competitor'
  );
  return db.prepare('SELECT * FROM rivals WHERE id = ?').get(id);
}

export async function scanLeadForRivals(leadId, { refreshPricing = false } = {}) {
  const lead = db.prepare('SELECT * FROM leads WHERE id = ?').get(leadId);
  if (!lead) throw new Error('Lead not found');

  if (lead.rival_manual_override === 0) {
    return {
      leadId,
      companyName: lead.company_name,
      usesRivalSoftware: false,
      rivalsFound: [],
      skipped: 'manual_override_no',
    };
  }

  let rivalsFound = [];
  let pagesScanned = 0;
  let allSoftware = detectSoftware(lead.current_software || '');

  if (lead.website_url) {
    const { htmlChunks, pagesScanned: n } = await deepScanWebsiteForRivals(lead.website_url);
    pagesScanned = n;
    const evidence = collectEvidence(htmlChunks);
    rivalsFound = evidence.rivals;
    allSoftware = [...new Set([...allSoftware, ...evidence.allSoftware])];
  } else if (lead.current_software) {
    for (const product of lead.current_software.split(',').map((s) => s.trim())) {
      const match = RIVAL_CATALOG.find(
        (r) => r.automation_product.toLowerCase() === product.toLowerCase()
      );
      if (match) rivalsFound.push({ ...match, foundOnPages: [], evidence: 'Previously detected software field' });
    }
  }

  db.prepare('DELETE FROM lead_rival_links WHERE lead_id = ?').run(leadId);

  const linkedRivals = [];
  let topConfidence = null;
  for (const hit of rivalsFound) {
    const catalog = RIVAL_CATALOG.find((r) => r.automation_product === hit.automation_product) || hit;
    const rivalRow = await ensureRivalInDatabase(catalog, refreshPricing);
    const notes = `Found on: ${(hit.foundOnPages || []).slice(0, 3).join(', ') || hit.evidence || 'website scan'}`;
    const conf = hit.confidence || 'medium';
    if (!topConfidence || conf === 'high') topConfidence = conf;
    db.prepare(`
      INSERT OR REPLACE INTO lead_rival_links (lead_id, rival_id, relationship, notes, confidence)
      VALUES (?, ?, 'uses_competitor', ?, ?)
    `).run(leadId, rivalRow.id, notes, conf);
    const detectedOn = (hit.foundOnPages || [])[0] || null;
    linkedRivals.push({
      ...rivalRow,
      link_notes: notes,
      confidence: conf,
      detected_on_url: detectedOn,
      vendor_website: rivalRow.website_url,
    });
  }

  const rivalNames = linkedRivals.map((r) => r.automation_product).join(', ');
  const usesRival =
    lead.rival_manual_override === 1 ? true : linkedRivals.length > 0;

  const updated = db.prepare('SELECT * FROM leads WHERE id = ?').get(leadId);
  db.prepare(`
    UPDATE leads SET
      current_software = ?,
      rival_automation = ?,
      rival_confidence = ?,
      has_website = ?,
      lead_score = ?,
      updated_at = datetime('now')
    WHERE id = ?
  `).run(
    allSoftware.length ? allSoftware.join(', ') : lead.current_software,
    usesRival ? rivalNames || lead.rival_automation || 'Yes (manual)' : null,
    usesRival ? topConfidence || 'medium' : null,
    lead.website_url ? 1 : lead.has_website,
    computeLeadScore({
      ...updated,
      rival_automation: usesRival ? rivalNames : null,
      rival_manual_override: lead.rival_manual_override,
    }),
    leadId
  );

  return {
    leadId,
    companyName: lead.company_name,
    usesRivalSoftware: usesRival,
    rivalsFound: linkedRivals,
    pagesScanned,
    allSoftware,
  };
}

export async function scanAllLeadsForRivals({
  refreshPricing = false,
  leadIds = null,
  onProgress,
  isCancelled,
} = {}) {
  let leads = db.prepare('SELECT id, company_name, website_url FROM leads ORDER BY company_name').all();
  if (leadIds?.length) {
    const set = new Set(leadIds);
    leads = leads.filter((l) => set.has(l.id));
  }

  const results = [];
  let withRivals = 0;
  let withoutRivals = 0;
  let noWebsite = 0;

  for (let i = 0; i < leads.length; i++) {
    if (isCancelled?.()) throw new Error('Cancelled');
    const lead = leads[i];
    if (!lead.website_url) noWebsite++;
    onProgress?.(`Rival scan: ${lead.company_name}`, i, leads.length);
    const result = await scanLeadForRivals(lead.id, { refreshPricing });
    results.push(result);
    if (result.usesRivalSoftware) withRivals++;
    else withoutRivals++;
    await delay(400);
  }

  const summary = db
    .prepare(
      `SELECT r.*, COUNT(lrl.lead_id) as lead_count
       FROM rivals r
       LEFT JOIN lead_rival_links lrl ON lrl.rival_id = r.id
       GROUP BY r.id
       HAVING lead_count > 0
       ORDER BY lead_count DESC`
    )
    .all();

  return {
    scanned: leads.length,
    withRivals,
    withoutRivals,
    noWebsite,
    results,
    summary,
  };
}

export async function seedCatalogRivals() {
  for (const entry of RIVAL_CATALOG) {
    await ensureRivalInDatabase(entry, false);
  }
}

export async function refreshRivalPricing() {
  const monthAgo = db.prepare(`SELECT datetime('now', '-30 days') as d`).get().d;
  const stale = db
    .prepare(
      `SELECT automation_product FROM rivals
       WHERE pricing_scraped_at IS NULL OR pricing_scraped_at < ?`
    )
    .all(monthAgo);
  let updated = 0;
  for (const entry of RIVAL_CATALOG) {
    if (stale.some((s) => s.automation_product === entry.automation_product) || stale.length === 0) {
      await ensureRivalInDatabase(entry, true);
      updated++;
      await delay(500);
    }
  }
  return { pricingUpdated: updated };
}

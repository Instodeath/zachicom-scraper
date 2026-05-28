import { v4 as uuid } from 'uuid';
import db from './db.js';
import {
  queueJob,
  getJob,
  getActiveJob,
  cancelJob,
  recalcAllScores,
} from './services/jobRunner.js';
import { refreshLeadGoogle } from './services/googleRefresh.js';
import { scanLeadForRivals } from './services/rivalScanner.js';
import { getBattlecard } from './services/rivalCatalog.js';
import { isSwitchOpportunity, computeLeadScore, explainLeadScore } from './services/leadScore.js';
import { rescrapeLead } from './services/scraperPipeline.js';
import {
  checkPythonScrapeGraphReady,
  isPythonScrapeGraphAvailable,
} from './services/scrapegraphScraper.js';
import { isScrapeGraphApiConfigured } from './services/scrapegraphApi.js';
import { US_STATES, regionsForUi } from '../data/usStates.js';
import { EXPANDED_SCRAPE_QUERIES, DEFAULT_SCRAPE_QUERY } from './data/searchQueries.js';
import { buildExportRows, buildLeadsReportHtml, getReportFilename } from './services/docsReport.js';
import { resolveAutoZips, describeZipSample } from './services/zipResolver.js';
import {
  isGoogleDocsExportConfigured,
  createLeadsGoogleDoc,
} from './services/googleDocsExport.js';

const SALES_STATUSES = ['new', 'contacted', 'demo', 'won', 'lost'];

function parseDetectedUrl(linkNotes) {
  if (!linkNotes) return null;
  const m = linkNotes.match(/Found on:\s*(https?:\/\/[^\s,]+)/i);
  if (m) return m[1];
  const m2 = linkNotes.match(/(https?:\/\/[^\s,]+)/);
  return m2 ? m2[1] : null;
}

export function registerRoutes(app) {
  app.get('/api/health', (_, res) => {
    const mode = process.env.SCRAPEGRAPH_MODE || 'cheerio';
    res.json({
      ok: true,
      googleApiConfigured: Boolean(process.env.GOOGLE_PLACES_API_KEY),
      webhookConfigured: Boolean(process.env.WEBHOOK_URL),
      port: process.env.PORT || 3847,
      scrapegraph: {
        mode,
        websiteScraper: mode === 'cheerio' ? 'cheerio' : 'scrapegraph-or-fallback',
        pythonReady: mode === 'cheerio' ? null : checkPythonScrapeGraphReady(),
        pythonScriptExists: isPythonScrapeGraphAvailable(),
        apiConfigured: isScrapeGraphApiConfigured(),
        hint:
          mode === 'cheerio'
            ? 'Using fast Cheerio scraper (no Python). Set SCRAPEGRAPH_MODE=api + API key for AI extraction.'
            : undefined,
      },
      googleDocsExport: isGoogleDocsExportConfigured(),
      states: US_STATES,
      regions: regionsForUi(),
    });
  });

  app.get('/api/jobs/active', (_, res) => {
    res.json(getActiveJob() || null);
  });

  app.get('/api/jobs/:id', (req, res) => {
    const job = getJob(req.params.id);
    if (!job) return res.status(404).json({ error: 'Job not found' });
    res.json(job);
  });

  app.post('/api/jobs/:id/cancel', (req, res) => {
    res.json(cancelJob(req.params.id));
  });

  app.get('/api/scrape/regions', (_, res) => {
    res.json({
      states: US_STATES,
      regions: regionsForUi(),
      defaultQuery: DEFAULT_SCRAPE_QUERY,
      expandedQueries: EXPANDED_SCRAPE_QUERIES,
      expandedQueryCount: EXPANDED_SCRAPE_QUERIES.length,
    });
  });

  app.post('/api/scrape', (req, res) => {
    try {
      const {
        query = 'landscaping',
        location = '',
        autoRivalScan = false,
        expandQueries = true,
        maxPages,
        states,
        regions,
        skipExisting = true,
      } = req.body || {};
      const job = queueJob('scrape', {
        query,
        location,
        autoRivalScan,
        expandQueries,
        maxPages,
        states,
        regions,
        skipExisting,
      });
      res.status(202).json(job);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post('/api/states/scrape', (req, res) => {
    try {
      const {
        states = [],
        regions = [],
        query = 'landscaping',
        location = '',
        autoRivalScan = false,
        expandQueries = true,
        maxPages,
        alsoRunLocation = true,
        useAutoZips = false,
        zipCount = 8,
        skipExisting = true,
      } = req.body || {};
      const job = queueJob('state_scrape', {
        states: [...(Array.isArray(states) ? states : String(states).split(/[\s,;]+/)), ...(Array.isArray(regions) ? regions : [regions])].filter(Boolean),
        query,
        location,
        autoRivalScan,
        expandQueries,
        maxPages,
        alsoRunLocation,
        useAutoZips,
        zipCount,
        skipExisting,
      });
      res.status(202).json(job);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get('/api/scrape/sample-zips', (req, res) => {
    try {
      const zipCount = Number(req.query.count) || 10;
      const states = req.query.states
        ? String(req.query.states).split(/[\s,;]+/)
        : req.query.state
          ? [req.query.state]
          : [];
      const zips = resolveAutoZips({
        states,
        location: req.query.location || '',
        city: req.query.city || '',
        stateCode: req.query.stateCode || req.query.state || '',
        zipCount,
      });
      if (!zips.length) {
        return res.status(400).json({ error: 'No ZIPs found — select a US state or region' });
      }
      res.json({
        zips,
        count: zips.length,
        description: describeZipSample(zips, { states, stateCode: req.query.state }),
      });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post('/api/territory/scrape', (req, res) => {
    try {
      const {
        zips = [],
        query,
        autoRivalScan = false,
        expandQueries = true,
        maxPages,
        autoZips = false,
        zipCount = 10,
        states = [],
        regions = [],
        location = '',
        city = '',
        stateCode = '',
        skipExisting = true,
      } = req.body || {};
      const list = Array.isArray(zips) ? zips : String(zips).split(/[\s,;]+/).filter(Boolean);
      const job = queueJob('territory_scrape', {
        zips: list,
        query,
        autoRivalScan,
        expandQueries,
        maxPages,
        autoZips: autoZips || list.length === 0,
        zipCount,
        states,
        regions,
        location,
        city,
        stateCode,
        skipExisting,
      });
      res.status(202).json(job);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post('/api/rivals/scan-all', (req, res) => {
    try {
      const { refreshPricing = false, leadIds } = req.body || {};
      const job = queueJob('rival_scan', { refreshPricing, leadIds });
      res.status(202).json(job);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post('/api/leads/dedupe', (_, res) => {
    try {
      const job = queueJob('dedupe', {});
      res.status(202).json(job);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post('/api/leads/recalc-estimates', (_, res) => {
    try {
      recalcAllScores();
      res.json({ ok: true });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post('/api/leads/import', (req, res) => {
    try {
      const { names, location = '' } = req.body || {};
      const job = queueJob('import_enrich', { names, location });
      res.status(202).json(job);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post('/api/rivals/refresh-pricing', (_, res) => {
    try {
      const job = queueJob('pricing_refresh', {});
      res.status(202).json(job);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get('/api/leads', (req, res) => {
    const { q, state, focus, switchOpportunity, noRival, hasPhone, status, sort } = req.query;
    let sql = 'SELECT * FROM leads WHERE 1=1';
    const params = [];

    if (q) {
      sql += ' AND (company_name LIKE ? OR city LIKE ? OR services LIKE ?)';
      const like = `%${q}%`;
      params.push(like, like, like);
    }
    if (state) {
      sql += ' AND UPPER(TRIM(state)) = UPPER(TRIM(?))';
      params.push(state);
    }
    if (focus) {
      sql += ' AND focus_type = ?';
      params.push(focus);
    }
    if (noRival === '1') {
      sql += ` AND (rival_automation IS NULL OR rival_automation = '')
        AND (rival_manual_override IS NULL OR rival_manual_override != 1)`;
    }
    if (hasPhone === '1') {
      sql += ` AND phone IS NOT NULL AND phone != ''`;
    }
    if (status) {
      sql += ' AND sales_status = ?';
      params.push(status);
    }

    if (sort === 'score') sql += ' ORDER BY lead_score DESC NULLS LAST';
    else if (sort === 'recent') sql += ' ORDER BY updated_at DESC, created_at DESC';
    else sql += ' ORDER BY updated_at DESC';

    let rows = db.prepare(sql).all(...params);

    if (switchOpportunity === '1') {
      rows = rows.filter(isSwitchOpportunity);
    }

    res.json(rows);
  });

  app.get('/api/leads/map', (_, res) => {
    const rows = db
      .prepare(
        `SELECT id, company_name, latitude, longitude, lead_score, rival_automation, phone, city, state
         FROM leads WHERE latitude IS NOT NULL AND longitude IS NOT NULL`
      )
      .all();
    res.json(rows);
  });

  app.get('/api/leads/:id', (req, res) => {
    const lead = db.prepare('SELECT * FROM leads WHERE id = ?').get(req.params.id);
    if (!lead) return res.status(404).json({ error: 'Not found' });
    const linkedRivals = db
      .prepare(
        `SELECT r.*, lrl.relationship, lrl.notes as link_notes, lrl.confidence
         FROM lead_rival_links lrl
         JOIN rivals r ON r.id = lrl.rival_id
         WHERE lrl.lead_id = ?`
      )
      .all(req.params.id);
    const scoreExplanation = explainLeadScore(lead);
    const linkedRivalsEnriched = linkedRivals.map((r) => ({
      ...r,
      detected_on_url: parseDetectedUrl(r.link_notes),
      vendor_website: r.website_url,
    }));
    res.json({
      ...lead,
      linkedRivals: linkedRivalsEnriched,
      switchOpportunity: isSwitchOpportunity(lead),
      scoreExplanation,
    });
  });

  app.patch('/api/leads/:id', (req, res) => {
    const allowed = [
      'company_name', 'phone', 'address_full', 'owner_name', 'owner_phone', 'owner_email',
      'employee_count_estimate', 'monthly_revenue_estimate', 'monthly_profit_estimate',
      'crew_type', 'focus_type', 'services', 'current_software', 'notes', 'sales_status',
      'rival_manual_override',
    ];
    const body = req.body || {};
    const sets = [];
    const vals = [];
    for (const k of allowed) {
      if (body[k] !== undefined) {
        sets.push(`${k} = ?`);
        vals.push(body[k]);
      }
    }
    if (!sets.length) return res.status(400).json({ error: 'No fields' });
    sets.push("updated_at = datetime('now')");
    vals.push(req.params.id);
    db.prepare(`UPDATE leads SET ${sets.join(', ')} WHERE id = ?`).run(...vals);
    const lead = db.prepare('SELECT * FROM leads WHERE id = ?').get(req.params.id);
    db.prepare('UPDATE leads SET lead_score = ? WHERE id = ?').run(
      computeLeadScore(lead),
      req.params.id
    );
    res.json(db.prepare('SELECT * FROM leads WHERE id = ?').get(req.params.id));
  });

  app.delete('/api/leads/:id', (req, res) => {
    db.prepare('DELETE FROM leads WHERE id = ?').run(req.params.id);
    res.json({ ok: true });
  });

  app.post('/api/leads/:id/rescrape', async (req, res) => {
    try {
      const lead = await rescrapeLead(req.params.id, process.env.GOOGLE_PLACES_API_KEY);
      res.json(lead);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post('/api/leads/:id/refresh-google', async (req, res) => {
    try {
      const lead = await refreshLeadGoogle(req.params.id, process.env.GOOGLE_PLACES_API_KEY);
      res.json(lead);
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post('/api/leads/:id/scan-rivals', async (req, res) => {
    try {
      const result = await scanLeadForRivals(req.params.id, req.body || {});
      const lead = db.prepare('SELECT * FROM leads WHERE id = ?').get(req.params.id);
      const linkedRivals = db
        .prepare(
          `SELECT r.*, lrl.notes as link_notes, lrl.confidence
           FROM lead_rival_links lrl JOIN rivals r ON r.id = lrl.rival_id WHERE lrl.lead_id = ?`
        )
        .all(req.params.id);
      res.json({ ...result, lead, linkedRivals });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get('/api/export/leads.csv', (req, res) => {
    sendCsv(res, 'leads.csv', buildExportRows(req.query));
  });

  app.get('/api/export/outreach.csv', (req, res) => {
    const rows = buildExportRows({ noRival: '1', hasPhone: '1', ...req.query });
    sendCsv(res, 'outreach.csv', rows);
  });

  app.get('/api/export/hubspot.csv', (req, res) => {
    const rows = buildExportRows(req.query).map((r) => ({
      'Company Name': r.company_name,
      Phone: r.phone,
      Email: r.owner_email,
      City: r.city,
      State: r.state,
      'Lead Score': r.lead_score,
      Notes: r.notes,
    }));
    sendCsv(res, 'hubspot-leads.csv', rows);
  });

  app.get('/api/export/google-docs', (req, res) => {
    try {
      const leads = buildExportRows(req.query);
      if (!leads.length) {
        return res.status(400).send('No leads to export — run a scrape first.');
      }
      const html = buildLeadsReportHtml(leads, {
        title: req.query.title || undefined,
        subtitle: req.query.subtitle || 'Landscaping & lawn care companies — full intelligence report',
      });
      const filename = getReportFilename();
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.send(html);
    } catch (e) {
      res.status(500).send(e.message);
    }
  });

  app.get('/api/export/google-docs/preview', (req, res) => {
    try {
      const leads = buildExportRows(req.query);
      if (!leads.length) {
        return res.status(400).send('<p>No leads to export.</p>');
      }
      const html = buildLeadsReportHtml(leads, {
        subtitle: 'Preview — use Download or Create Google Doc to save',
      });
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.send(html);
    } catch (e) {
      res.status(500).send(e.message);
    }
  });

  app.post('/api/export/google-docs/create', async (req, res) => {
    try {
      if (!isGoogleDocsExportConfigured()) {
        return res.status(400).json({
          error: 'Google not connected',
          hint: 'Add OAuth credentials to .env and run: npm run setup:google-docs',
        });
      }
      const query = { ...req.query, ...(req.body?.filters || {}) };
      const leads = buildExportRows(query);
      if (!leads.length) {
        return res.status(400).json({ error: 'No leads to export' });
      }
      const doc = await createLeadsGoogleDoc(leads, {
        title: req.body?.title,
        subtitle: req.body?.subtitle,
      });
      res.json({ ok: true, ...doc, leadCount: leads.length });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get('/api/scrape-jobs', (_, res) => {
    res.json(db.prepare('SELECT * FROM scrape_jobs ORDER BY created_at DESC LIMIT 50').all());
  });

  app.get('/api/rivals', (_, res) => {
    res.json(db.prepare('SELECT * FROM rivals ORDER BY company_name').all());
  });

  app.get('/api/rivals/battlecard/:product', (req, res) => {
    const rival = db
      .prepare('SELECT * FROM rivals WHERE automation_product = ?')
      .get(req.params.product);
    const card = getBattlecard(req.params.product);
    res.json({ rival, battlecard: card, yourProduct: process.env.YOUR_PRODUCT_NAME || 'Your automation platform' });
  });

  app.get('/api/rivals/summary', (_, res) => {
    const rivals = db
      .prepare(
        `SELECT r.*, COUNT(lrl.lead_id) as lead_count
         FROM rivals r LEFT JOIN lead_rival_links lrl ON lrl.rival_id = r.id
         GROUP BY r.id ORDER BY lead_count DESC`
      )
      .all();
    res.json({ rivals });
  });
}

function sendCsv(res, filename, rows) {
  if (!rows.length) {
    res.setHeader('Content-Type', 'text/csv');
    return res.send('No data\n');
  }
  const headers = Object.keys(rows[0]);
  const escape = (v) => {
    const s = v == null ? '' : String(v);
    return s.includes(',') || s.includes('"') ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [headers.join(','), ...rows.map((r) => headers.map((h) => escape(r[h])).join(','))];
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', `attachment; filename=${filename}`);
  res.send(lines.join('\n'));
}

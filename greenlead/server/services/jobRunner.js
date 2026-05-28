import { v4 as uuid } from 'uuid';
import db from '../db.js';
import { runScrapeJob } from './scraperPipeline.js';
import {
  resolveStatesList,
  formatStateSearchLocation,
  US_REGIONS,
} from '../../data/usStates.js';
import { resolveAutoZips, describeZipSample } from './zipResolver.js';
import { scanAllLeadsForRivals, scanLeadForRivals } from './rivalScanner.js';
import { dedupeLeads } from './dedupe.js';
import { computeLeadScore } from './leadScore.js';
import { estimateCrewCount } from './estimator.js';
import { geocodeAddress } from './geocode.js';
import { refreshLeadGoogle } from './googleRefresh.js';
import { refreshRivalPricing } from './rivalScanner.js';

const cancelFlags = new Map();
let activeJobId = null;

function parsePayload(raw) {
  try {
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function createJob(type, payload = {}) {
  if (activeJobId) {
    const active = db.prepare('SELECT * FROM background_jobs WHERE id = ?').get(activeJobId);
    if (active?.status === 'running') {
      throw new Error('Another job is already running. Cancel it first or wait.');
    }
  }
  const id = uuid();
  db.prepare(`
    INSERT INTO background_jobs (id, type, status, payload, message)
    VALUES (?, ?, 'queued', ?, 'Queued')
  `).run(id, type, JSON.stringify(payload));
  return getJob(id);
}

export function getJob(id) {
  return db.prepare('SELECT * FROM background_jobs WHERE id = ?').get(id);
}

export function getActiveJob() {
  if (activeJobId) {
    const j = getJob(activeJobId);
    if (j && ['queued', 'running'].includes(j.status)) return j;
  }
  return db
    .prepare(
      `SELECT * FROM background_jobs WHERE status IN ('queued','running')
       ORDER BY created_at DESC LIMIT 1`
    )
    .get();
}

export function cancelJob(id) {
  cancelFlags.set(id, true);
  db.prepare(`
    UPDATE background_jobs SET status = 'cancelled', message = 'Cancelled by user',
      completed_at = datetime('now') WHERE id = ? AND status IN ('queued','running')
  `).run(id);
  if (activeJobId === id) activeJobId = null;
  return getJob(id);
}

function updateJob(id, fields) {
  const sets = [];
  const vals = [];
  for (const [k, v] of Object.entries(fields)) {
    sets.push(`${k} = ?`);
    vals.push(v);
  }
  vals.push(id);
  db.prepare(`UPDATE background_jobs SET ${sets.join(', ')} WHERE id = ?`).run(...vals);
}

function isCancelled(id) {
  return cancelFlags.get(id) === true;
}

async function fireWebhook(job) {
  const url = process.env.WEBHOOK_URL;
  if (!url) return;
  try {
    await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event: 'job.completed',
        jobId: job.id,
        type: job.type,
        status: job.status,
        result: job.result ? JSON.parse(job.result) : null,
      }),
      signal: AbortSignal.timeout(10000),
    });
  } catch (e) {
    console.warn('Webhook failed:', e.message);
  }
}

export async function startJob(id) {
  const job = getJob(id);
  if (!job || job.status !== 'queued') return job;

  activeJobId = id;
  cancelFlags.set(id, false);
  updateJob(id, { status: 'running', message: 'Starting…', progress: 0, total: 0 });

  try {
    const payload = parsePayload(job.payload);
    let result;

    switch (job.type) {
      case 'scrape':
        result = await runScrapeJobAsync(id, payload);
        break;
      case 'territory_scrape':
        result = await runTerritoryScrape(id, payload);
        break;
      case 'state_scrape':
        result = await runStateScrape(id, payload);
        break;
      case 'rival_scan':
        result = await runRivalScanJob(id, payload);
        break;
      case 'dedupe':
        result = dedupeLeads();
        recalcAllScores();
        break;
      case 'import_enrich':
        result = await runImportEnrich(id, payload);
        break;
      case 'pricing_refresh':
        result = await refreshRivalPricing();
        break;
      case 'geocode_all':
        result = await geocodeAllLeads(id);
        break;
      default:
        throw new Error(`Unknown job type: ${job.type}`);
    }

    if (isCancelled(id)) {
      updateJob(id, { status: 'cancelled', message: 'Cancelled', completed_at: new Date().toISOString() });
    } else {
      updateJob(id, {
        status: 'completed',
        message: 'Done',
        result: JSON.stringify(result),
        completed_at: new Date().toISOString(),
      });
    }
    const done = getJob(id);
    await fireWebhook(done);
    return done;
  } catch (e) {
    updateJob(id, {
      status: 'failed',
      error: e.message,
      message: friendlyError(e.message),
      completed_at: new Date().toISOString(),
    });
    throw e;
  } finally {
    cancelFlags.delete(id);
    if (activeJobId === id) activeJobId = null;
  }
}

export function queueJob(type, payload) {
  const job = createJob(type, payload);
  setImmediate(() => startJob(job.id).catch(() => {}));
  return job;
}

function friendlyError(msg) {
  if (/GOOGLE_PLACES_API_KEY/i.test(msg)) return 'Google API key missing — add to .env';
  if (/403|billing/i.test(msg)) return 'Google API billing or permissions issue — check Cloud Console';
  if (/ZERO_RESULTS|no results/i.test(msg)) return 'No businesses found in that area — try a wider search';
  return msg;
}

async function runScrapeJobAsync(jobId, payload) {
  const {
    query,
    location,
    autoRivalScan = false,
    expandQueries = true,
    maxPages,
    states,
    regions,
    skipExisting = true,
  } = payload;

  const stateList = resolveStatesList(states || regions || []);
  if (stateList.length > 0) {
    return runStateScrape(jobId, {
      query,
      location,
      states: stateList.map((s) => s.code),
      autoRivalScan,
      expandQueries,
      maxPages,
      alsoRunLocation: Boolean(String(location || '').trim()),
      skipExisting,
    });
  }

  updateJob(jobId, { message: 'Searching Google Places…', total: 1 });

  const apiKey = process.env.GOOGLE_PLACES_API_KEY;
  const onProgress = (msg, progress, total) => {
    if (isCancelled(jobId)) throw new Error('Cancelled');
    updateJob(jobId, { message: msg, progress, total });
  };

  const result = await runScrapeJob({
    query,
    location,
    apiKey,
    onProgress,
    jobId,
    expandQueries,
    maxPages,
    skipExisting,
  });

  recalcAllScores();
  geocodeLeadsWithoutCoords();

  if (autoRivalScan && !isCancelled(jobId)) {
    updateJob(jobId, { message: 'Scanning for competitor software…', type: 'scrape' });
    const rivalResult = await scanAllLeadsForRivals({
      onProgress: (msg, p, t) => updateJob(jobId, { message: msg, progress: p, total: t }),
      isCancelled: () => isCancelled(jobId),
    });
    result.rivalScan = rivalResult;
  }

  return result;
}

async function runStateScrape(jobId, payload) {
  const resolved = resolveStatesList([
    ...(payload.states || []),
    ...(payload.regions || []),
  ]);
  if (!resolved.length) {
    throw new Error('No states selected — pick at least one state or region');
  }
  const maxStates = Number(process.env.SCRAPE_MAX_STATES) || 51;
  const list = resolved.slice(0, maxStates);

  const {
    query = 'landscaping',
    autoRivalScan = false,
    expandQueries = true,
    maxPages,
    alsoRunLocation = true,
    location = '',
    useAutoZips = false,
    zipCount = 8,
    skipExisting = true,
  } = payload;

  const apiKey = process.env.GOOGLE_PLACES_API_KEY;
  let totalLeads = 0;
  let totalSkipped = 0;
  const loc = String(location || '').trim();
  const extraCity = alsoRunLocation && loc ? 1 : 0;
  updateJob(jobId, { total: list.length + extraCity, message: `State sweep: 0/${list.length} states` });

  if (extraCity) {
    if (isCancelled(jobId)) throw new Error('Cancelled');
    updateJob(jobId, { message: `City/region: ${loc}`, progress: 0 });
    const cityResult = await runScrapeJob({
      query,
      location: loc,
      apiKey,
      onProgress: () => {},
      expandQueries,
      maxPages,
      skipExisting,
    });
    totalLeads += cityResult.leadsFound || 0;
    totalSkipped += cityResult.leadsSkipped || 0;
    await new Promise((r) => setTimeout(r, 600));
  }

  for (let i = 0; i < list.length; i++) {
    if (isCancelled(jobId)) throw new Error('Cancelled');
    const state = list[i];
    const stateLoc = formatStateSearchLocation(state);
    updateJob(jobId, {
      progress: extraCity + i,
      message: `${state.code} — ${state.name} (${i + 1}/${list.length})`,
    });
    try {
      if (useAutoZips) {
        const stateZips = resolveAutoZips({ states: [state.code], zipCount });
        updateJob(jobId, {
          message: `${state.code}: ${stateZips.length} random ZIPs + state search`,
        });
        for (let z = 0; z < stateZips.length; z++) {
          if (isCancelled(jobId)) throw new Error('Cancelled');
          const zip = stateZips[z];
          updateJob(jobId, {
            message: `${state.code} ZIP ${zip} (${z + 1}/${stateZips.length})`,
          });
          const zr = await runScrapeJob({
            query,
            location: zip,
            apiKey,
            onProgress: () => {},
            expandQueries,
            maxPages: maxPages ?? 2,
            skipExisting,
          });
          totalLeads += zr.leadsFound || 0;
          totalSkipped += zr.leadsSkipped || 0;
          await new Promise((r) => setTimeout(r, 600));
        }
      }

      const r = await runScrapeJob({
        query,
        location: stateLoc,
        apiKey,
        onProgress: () => {},
        expandQueries,
        maxPages: maxPages ?? 2,
        skipExisting,
      });
      totalLeads += r.leadsFound || 0;
      totalSkipped += r.leadsSkipped || 0;
    } catch (e) {
      console.warn(`State scrape ${state.code} skipped:`, e.message);
    }
    await new Promise((r) => setTimeout(r, 800));
  }

  dedupeLeads();
  recalcAllScores();
  geocodeLeadsWithoutCoords();

  if (autoRivalScan && !isCancelled(jobId)) {
    await scanAllLeadsForRivals({
      isCancelled: () => isCancelled(jobId),
      onProgress: (msg, p, t) => updateJob(jobId, { message: msg, progress: p, total: t }),
    });
  }

  updateJob(jobId, { progress: list.length + extraCity });
  return {
    states: list.length,
    totalLeads,
    leadsSkipped: totalSkipped,
    stateCodes: list.map((s) => s.code),
  };
}

async function runTerritoryScrape(jobId, payload) {
  let zips = (payload.zips || []).map((z) => String(z).trim()).filter(Boolean);
  const {
    query = 'landscaping',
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
  } = payload;

  if (!zips.length && autoZips) {
    zips = resolveAutoZips({
      states,
      regions,
      location,
      city,
      stateCode,
      zipCount,
    });
    if (!zips.length) {
      throw new Error(
        'Could not find ZIPs for this area — select a state (e.g. Michigan) or enter ZIPs manually'
      );
    }
    updateJob(jobId, {
      message: describeZipSample(zips, { states: states.length ? states : [stateCode] }),
    });
  }

  if (!zips.length) {
    throw new Error('No ZIP codes — enter ZIPs manually or enable auto ZIPs and pick a state');
  }

  updateJob(jobId, { total: zips.length, message: `Territory: 0/${zips.length} ZIPs` });

  let totalLeads = 0;
  let totalSkipped = 0;
  for (let i = 0; i < zips.length; i++) {
    if (isCancelled(jobId)) throw new Error('Cancelled');
    const zip = zips[i];
    updateJob(jobId, {
      progress: i,
      message: `Scraping ZIP ${zip} (${i + 1}/${zips.length})`,
    });
    const r = await runScrapeJob({
      query,
      location: zip,
      apiKey: process.env.GOOGLE_PLACES_API_KEY,
      onProgress: () => {},
      expandQueries,
      maxPages: maxPages ?? 2,
      skipExisting,
    });
    totalLeads += r.leadsFound || 0;
    totalSkipped += r.leadsSkipped || 0;
    await new Promise((res) => setTimeout(res, 800));
  }

  dedupeLeads();
  recalcAllScores();
  geocodeLeadsWithoutCoords();

  if (autoRivalScan) {
    await scanAllLeadsForRivals({
      isCancelled: () => isCancelled(jobId),
      onProgress: (msg, p, t) => updateJob(jobId, { message: msg, progress: p, total: t }),
    });
  }

  updateJob(jobId, { progress: zips.length });
  return { zips: zips.length, zipList: zips, totalLeads, leadsSkipped: totalSkipped };
}

async function runRivalScanJob(jobId, payload) {
  return scanAllLeadsForRivals({
    refreshPricing: payload.refreshPricing,
    leadIds: payload.leadIds,
    isCancelled: () => isCancelled(jobId),
    onProgress: (msg, p, t) => updateJob(jobId, { message: msg, progress: p, total: t }),
  });
}

async function runImportEnrich(jobId, payload) {
  const names = payload.names || [];
  updateJob(jobId, { total: names.length });
  let count = 0;
  for (let i = 0; i < names.length; i++) {
    if (isCancelled(jobId)) throw new Error('Cancelled');
    updateJob(jobId, { progress: i, message: `Importing: ${names[i]}` });
    await runScrapeJob({
      query: names[i],
      location: payload.location || '',
      apiKey: process.env.GOOGLE_PLACES_API_KEY,
    });
    count++;
  }
  recalcAllScores();
  return { imported: count };
}

async function geocodeAllLeads(jobId) {
  const leads = db
    .prepare('SELECT id, address_full FROM leads WHERE latitude IS NULL AND address_full IS NOT NULL')
    .all();
  updateJob(jobId, { total: leads.length });
  for (let i = 0; i < leads.length; i++) {
    if (isCancelled(jobId)) throw new Error('Cancelled');
    const coords = await geocodeAddress(leads[i].address_full);
    if (coords) {
      db.prepare('UPDATE leads SET latitude = ?, longitude = ? WHERE id = ?').run(
        coords.lat,
        coords.lng,
        leads[i].id
      );
    }
    updateJob(jobId, { progress: i + 1, message: `Geocoding ${i + 1}/${leads.length}` });
    await new Promise((r) => setTimeout(r, 1100));
  }
  return { geocoded: leads.length };
}

function geocodeLeadsWithoutCoords() {
  setImmediate(async () => {
    const leads = db
      .prepare('SELECT id, address_full FROM leads WHERE latitude IS NULL AND address_full IS NOT NULL LIMIT 5')
      .all();
    for (const l of leads) {
      const c = await geocodeAddress(l.address_full);
      if (c) db.prepare('UPDATE leads SET latitude = ?, longitude = ? WHERE id = ?').run(c.lat, c.lng, l.id);
      await new Promise((r) => setTimeout(r, 1100));
    }
  });
}

export function recalcAllScores() {
  const leads = db.prepare('SELECT * FROM leads').all();
  const stmt = db.prepare(`
    UPDATE leads SET
      crew_count_estimate = ?, crew_count_confidence = ?, crew_count_notes = ?,
      lead_score = ?
    WHERE id = ?
  `);
  for (const l of leads) {
    const serviceCount = (l.services || '').split(',').filter(Boolean).length;
    const crew = estimateCrewCount({
      text: [l.company_name, l.services, l.notes].filter(Boolean).join(' '),
      employeeCount: l.employee_count_estimate,
      reviewCount: l.google_review_count,
      crewType: l.crew_type,
      serviceCount,
    });
    const enriched = {
      ...l,
      crew_count_estimate: crew.count,
      crew_count_confidence: crew.confidence,
    };
    stmt.run(crew.count, crew.confidence, crew.notes, computeLeadScore(enriched), l.id);
  }
}

export { refreshLeadGoogle, US_REGIONS };

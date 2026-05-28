import { v4 as uuid } from 'uuid';
import db from '../db.js';
import { searchLandscapingExpanded } from './googlePlaces.js';
import { scrapeWebsite } from './websiteScraper.js';
import {
  estimateEmployees,
  estimateCrewCount,
  estimateFinancials,
  inferCrewType,
  inferFocusType,
  detectSoftware,
} from './estimator.js';
import { computeLeadScore } from './leadScore.js';
import { scanLeadForRivals } from './rivalScanner.js';

// #region agent log
function debugLog(location, message, data, hypothesisId) {
  fetch('http://127.0.0.1:7452/ingest/d0e28321-d8e6-40df-b855-cd8401b180c9', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Debug-Session-Id': 'ad9a90' },
    body: JSON.stringify({
      sessionId: 'ad9a90',
      location,
      message,
      data,
      hypothesisId,
      timestamp: Date.now(),
    }),
  }).catch(() => {});
}

function undefinedLeadFields(lead) {
  return Object.entries(lead)
    .filter(([, v]) => v === undefined)
    .map(([k]) => k);
}

function nullifyUndefined(lead) {
  const keys = undefinedLeadFields(lead);
  for (const k of keys) lead[k] = null;
  return keys;
}
// #endregion

function normalizePhone(p) {
  if (!p) return null;
  const d = String(p).replace(/\D/g, '');
  return d.length >= 10 ? d.slice(-10) : null;
}

/** In-memory index of leads already in DB (for fast skip during scrape). */
export function loadExistingLeadIndex() {
  const rows = db.prepare('SELECT id, google_place_id, phone, company_name FROM leads').all();
  const byPlace = new Map();
  const byPhone = new Map();
  for (const row of rows) {
    if (row.google_place_id && !String(row.google_place_id).startsWith('manual-')) {
      byPlace.set(row.google_place_id, row);
    }
    const ph = normalizePhone(row.phone);
    if (ph) byPhone.set(ph, row);
  }
  return { byPlace, byPhone };
}

export function findExistingLead(place, index) {
  if (!index || !place) return null;
  if (place.placeId && index.byPlace.has(place.placeId)) {
    return index.byPlace.get(place.placeId);
  }
  const ph = normalizePhone(place.phone);
  if (ph && index.byPhone.has(ph)) return index.byPhone.get(ph);
  return null;
}

function registerInIndex(index, lead) {
  if (!index || !lead) return;
  if (lead.google_place_id && !lead.google_place_id.startsWith('manual-')) {
    index.byPlace.set(lead.google_place_id, {
      id: lead.id,
      google_place_id: lead.google_place_id,
      phone: lead.phone,
      company_name: lead.company_name,
    });
  }
  const ph = normalizePhone(lead.phone);
  if (ph) {
    index.byPhone.set(ph, {
      id: lead.id,
      google_place_id: lead.google_place_id,
      phone: lead.phone,
      company_name: lead.company_name,
    });
  }
}

export async function runScrapeJob({
  query,
  location,
  apiKey,
  onProgress,
  jobId,
  expandQueries = true,
  maxPages,
  skipExisting = true,
}) {
  const scrapeJobId = uuid();
  db.prepare(`
    INSERT INTO scrape_jobs (id, query, location, status) VALUES (?, ?, ?, 'running')
  `).run(scrapeJobId, query, location || '');

  try {
    onProgress?.(
      expandQueries ? 'Deep search: multiple queries + pages…' : 'Searching Google Places…',
      0,
      1
    );
    const places = await searchLandscapingExpanded(query, location, apiKey, {
      expandQueries,
      maxPages,
    });
    const shouldSkip =
      skipExisting !== false &&
      process.env.SKIP_EXISTING_LEADS !== 'false';
    const existingIndex = shouldSkip ? loadExistingLeadIndex() : null;

    let count = 0;
    let skipped = 0;

    onProgress?.(
      shouldSkip
        ? `Enriching ${places.length} businesses (skipping already scanned)…`
        : `Enriching ${places.length} businesses…`,
      0,
      places.length
    );

    for (let i = 0; i < places.length; i++) {
      const place = places[i];
      const existing = findExistingLead(place, existingIndex);
      if (existing) {
        skipped++;
        onProgress?.(
          `Skip ${place.companyName} — already scanned`,
          i,
          places.length
        );
        continue;
      }

      onProgress?.(`Scraping ${place.companyName} (${i + 1}/${places.length})`, i, places.length);
      const lead = await enrichLead(place);
      upsertLead(lead);
      registerInIndex(existingIndex, lead);
      count++;
    }

    db.prepare(`
      UPDATE scrape_jobs SET status = 'completed', leads_found = ?, completed_at = datetime('now')
      WHERE id = ?
    `).run(count, scrapeJobId);

    return {
      jobId: scrapeJobId,
      leadsFound: count,
      leadsSkipped: skipped,
      placesFound: places.length,
      placesEnriched: count,
    };
  } catch (e) {
    db.prepare(`
      UPDATE scrape_jobs SET status = 'failed', error = ?, completed_at = datetime('now')
      WHERE id = ?
    `).run(e.message, scrapeJobId);
    throw e;
  }
}

async function enrichLead(place) {
  const id = uuid();
  let web = { hasWebsite: place.hasWebsite, websiteUrl: place.websiteUrl };

  if (place.websiteUrl) {
    web = await scrapeWebsite(place.websiteUrl);
  }

  const combinedText = [
    place.companyName,
    web.rawTextSample,
    (place.types || []).join(' '),
  ].join(' ');

  const softwareFromGoogle = detectSoftware(combinedText).join(', ');
  const currentSoftware =
    [web.currentSoftware, softwareFromGoogle].filter(Boolean).join(', ') || null;

  const services =
    web.services ||
    extractServicesFromTypes(place.types).join(', ') ||
    null;

  const { count: employeeCount, confidence } = estimateEmployees({
    reviewCount: place.googleReviewCount || 0,
    types: place.types || [],
    serviceCount: (services || '').split(',').filter(Boolean).length,
  });

  const focusType =
    web.focusType && web.focusType !== 'unknown'
      ? web.focusType
      : inferFocusType(combinedText);

  const { monthlyRevenue, monthlyProfit, notes } = estimateFinancials(
    employeeCount,
    focusType
  );

  const crewType =
    web.crewType && web.crewType !== 'unknown'
      ? web.crewType
      : inferCrewType(combinedText, employeeCount);

  const serviceCount = (services || '').split(',').filter(Boolean).length;
  const crewEstimate = estimateCrewCount({
    text: combinedText,
    employeeCount,
    reviewCount: place.googleReviewCount || 0,
    crewType,
    serviceCount,
  });

  const lead = {
    id,
    company_name: place.companyName,
    phone: place.phone,
    address_full: place.addressFull,
    city: place.city,
    state: place.state,
    zip: place.zip,
    employee_count_estimate: employeeCount,
    employee_count_confidence: confidence,
    monthly_revenue_estimate: monthlyRevenue,
    monthly_profit_estimate: monthlyProfit,
    estimate_notes: notes,
    crew_type: crewType,
    crew_count_estimate: crewEstimate.count,
    crew_count_confidence: crewEstimate.confidence,
    crew_count_notes: crewEstimate.notes,
    focus_type: focusType,
    services,
    has_website: web.hasWebsite || place.hasWebsite ? 1 : 0,
    website_url: web.websiteUrl || place.websiteUrl,
    current_software: currentSoftware,
    google_status: place.googleStatus,
    google_rating: place.googleRating,
    google_review_count: place.googleReviewCount,
    google_place_id: place.placeId || `manual-${uuid()}`,
    google_maps_url: place.googleMapsUrl,
    owner_name: web.ownerName,
    owner_phone: web.ownerPhone,
    owner_email: web.ownerEmail,
    rival_automation: null,
    scrape_source: web.scrapeEngine
      ? `google_places+${web.scrapeEngine}`
      : 'google_places+website',
    scrape_status: web.error ? 'partial' : 'complete',
    scrape_error: web.error,
  };

  lead.lead_score = computeLeadScore(lead);

  // #region agent log
  const undefinedAfterEnrich = undefinedLeadFields(lead);
  debugLog(
    'scraperPipeline.js:enrichLead',
    'lead enriched',
    {
      company: lead.company_name,
      hadWebsiteUrl: Boolean(place.websiteUrl),
      webCrewType: web.crewType ?? null,
      webFocusType: web.focusType ?? null,
      crewType: lead.crew_type,
      focusType: lead.focus_type,
      undefinedFields: undefinedAfterEnrich,
    },
    'A'
  );
  // #endregion

  return lead;
}

function extractServicesFromTypes(types) {
  const map = {
    landscaper: 'landscaping',
    lawn_care_service: 'lawn care',
    general_contractor: 'contracting',
  };
  return (types || [])
    .filter((t) => map[t])
    .map((t) => map[t]);
}

function upsertLead(lead) {
  let existing = null;
  if (lead.google_place_id && !lead.google_place_id.startsWith('manual-')) {
    existing = db
      .prepare('SELECT id FROM leads WHERE google_place_id = ?')
      .get(lead.google_place_id);
  }
  if (!existing && lead.phone) {
    const digits = lead.phone.replace(/\D/g, '').slice(-10);
    if (digits.length === 10) {
      existing = db
        .prepare(`SELECT id FROM leads WHERE REPLACE(REPLACE(REPLACE(phone,'-',''),' ',''),'(','') LIKE ?`)
        .get(`%${digits}`);
    }
  }

  // #region agent log
  const undefinedBeforeBind = undefinedLeadFields(lead);
  nullifyUndefined(lead);
  debugLog(
    'scraperPipeline.js:upsertLead',
    'binding lead to sqlite',
    {
      company: lead.company_name,
      path: existing ? 'UPDATE' : 'INSERT',
      param13_crew_type: lead.crew_type,
      param13_type: typeof lead.crew_type,
      hadUndefined: undefinedBeforeBind,
      sanitizedCount: undefinedBeforeBind.length,
    },
    existing ? 'D' : 'A'
  );
  // #endregion

  if (existing) {
    try {
    db.prepare(`
      UPDATE leads SET
        company_name = ?, phone = ?, address_full = ?, city = ?, state = ?, zip = ?,
        employee_count_estimate = ?, employee_count_confidence = ?,
        monthly_revenue_estimate = ?, monthly_profit_estimate = ?, estimate_notes = ?,
        crew_type = ?, crew_count_estimate = ?, crew_count_confidence = ?, crew_count_notes = ?,
        focus_type = ?, services = ?, has_website = ?, website_url = ?,
        current_software = ?, google_status = ?, google_rating = ?, google_review_count = ?,
        google_maps_url = ?, owner_name = ?, owner_phone = ?, owner_email = ?,
        scrape_source = ?, scrape_status = ?, scrape_error = ?,
        lead_score = ?, updated_at = datetime('now')
      WHERE id = ?
    `).run(
      lead.company_name, lead.phone, lead.address_full, lead.city, lead.state, lead.zip,
      lead.employee_count_estimate, lead.employee_count_confidence,
      lead.monthly_revenue_estimate, lead.monthly_profit_estimate, lead.estimate_notes,
      lead.crew_type, lead.crew_count_estimate, lead.crew_count_confidence, lead.crew_count_notes,
      lead.focus_type, lead.services, lead.has_website, lead.website_url,
      lead.current_software, lead.google_status, lead.google_rating, lead.google_review_count,
      lead.google_maps_url, lead.owner_name, lead.owner_phone, lead.owner_email,
      lead.scrape_source, lead.scrape_status, lead.scrape_error,
      lead.lead_score,
      existing.id
    );
    // #region agent log
    debugLog('scraperPipeline.js:upsertLead', 'UPDATE ok', { company: lead.company_name }, 'D');
    // #endregion
    return existing.id;
    } catch (e) {
      // #region agent log
      debugLog('scraperPipeline.js:upsertLead', 'UPDATE failed', { error: e.message, company: lead.company_name }, 'D');
      // #endregion
      throw e;
    }
  }

  try {
  db.prepare(`
    INSERT INTO leads (
      id, company_name, phone, address_full, city, state, zip,
      employee_count_estimate, employee_count_confidence,
      monthly_revenue_estimate, monthly_profit_estimate, estimate_notes,
      crew_type, crew_count_estimate, crew_count_confidence, crew_count_notes,
      focus_type, services, has_website, website_url,
      current_software, google_status, google_rating, google_review_count,
      google_place_id, google_maps_url, owner_name, owner_phone, owner_email,
      rival_automation, scrape_source, scrape_status, scrape_error, lead_score
    ) VALUES (
      ?, ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?,
      ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?
    )
  `).run(
    lead.id, lead.company_name, lead.phone, lead.address_full, lead.city, lead.state, lead.zip,
    lead.employee_count_estimate, lead.employee_count_confidence,
    lead.monthly_revenue_estimate, lead.monthly_profit_estimate, lead.estimate_notes,
    lead.crew_type, lead.crew_count_estimate, lead.crew_count_confidence, lead.crew_count_notes,
    lead.focus_type, lead.services, lead.has_website, lead.website_url,
    lead.current_software, lead.google_status, lead.google_rating, lead.google_review_count,
    lead.google_place_id, lead.google_maps_url, lead.owner_name, lead.owner_phone, lead.owner_email,
    lead.rival_automation, lead.scrape_source, lead.scrape_status, lead.scrape_error, lead.lead_score
  );
  // #region agent log
  debugLog('scraperPipeline.js:upsertLead', 'INSERT ok', { company: lead.company_name }, 'E');
  // #endregion
  return lead.id;
  } catch (e) {
    // #region agent log
    debugLog(
      'scraperPipeline.js:upsertLead',
      'INSERT failed',
      { error: e.message, company: lead.company_name, crew_type: lead.crew_type },
      'E'
    );
    // #endregion
    throw e;
  }
}

export async function rescrapeLead(leadId, apiKey) {
  const lead = db.prepare('SELECT * FROM leads WHERE id = ?').get(leadId);
  if (!lead) throw new Error('Lead not found');

  let place;
  if (lead.google_place_id && !lead.google_place_id.startsWith('manual-')) {
    const details = await import('./googlePlaces.js').then((m) =>
      m.getPlaceDetails(lead.google_place_id, apiKey)
    );
    place = {
      companyName: lead.company_name,
      phone: details.phone || lead.phone,
      addressFull: lead.address_full,
      city: lead.city,
      state: lead.state,
      zip: lead.zip,
      websiteUrl: lead.website_url,
      hasWebsite: Boolean(lead.has_website),
      googleStatus: details.googleStatus,
      googleRating: details.googleRating,
      googleReviewCount: details.googleReviewCount,
      placeId: lead.google_place_id,
      googleMapsUrl: details.googleMapsUrl || lead.google_maps_url,
      types: [],
    };
  } else {
    place = {
      companyName: lead.company_name,
      phone: lead.phone,
      addressFull: lead.address_full,
      city: lead.city,
      state: lead.state,
      zip: lead.zip,
      websiteUrl: lead.website_url,
      hasWebsite: Boolean(lead.has_website),
      googleStatus: lead.google_status,
      googleRating: lead.google_rating,
      googleReviewCount: lead.google_review_count,
      placeId: lead.google_place_id,
      googleMapsUrl: lead.google_maps_url,
      types: [],
    };
  }

  const enriched = await enrichLead(place);
  enriched.id = leadId;
  enriched.google_place_id = lead.google_place_id;
  upsertLead(enriched);
  return db.prepare('SELECT * FROM leads WHERE id = ?').get(leadId);
}

export { scanLeadForRivals };

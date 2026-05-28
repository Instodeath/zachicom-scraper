import {
  detectSoftware,
  inferCrewType,
  inferFocusType,
} from './estimator.js';

const LANDSCAPING_PROMPT = `Extract landscaping business lead data from this webpage:
- company_description (brief string)
- services (array of service names)
- focus_type (residential, commercial, both, or unknown)
- crew_type (single_crew, multi_crew, or unknown)
- owner_name, owner_email, owner_phone (or null)
- field_software (array of any field service software mentioned)
- raw_summary (1-3 sentences about the business)`;

function normalizeUrl(url) {
  let target = url.trim();
  if (!/^https?:\/\//i.test(target)) target = `https://${target}`;
  return target;
}

function mapApiData(data, target) {
  const payload = data?.json ?? data ?? {};
  const services = Array.isArray(payload?.services)
    ? payload.services
    : typeof payload?.services === 'string'
      ? payload.services.split(',').map((s) => s.trim()).filter(Boolean)
      : [];

  const software = Array.isArray(payload?.field_software)
    ? payload.field_software
    : detectSoftware(JSON.stringify(payload));

  const text = [
    payload?.company_description,
    payload?.raw_summary,
    services.join(' '),
  ]
    .filter(Boolean)
    .join(' ');

  const focusType = ['residential', 'commercial', 'both', 'unknown'].includes(
    payload?.focus_type
  )
    ? payload.focus_type
    : inferFocusType(text);

  const crewType = ['single_crew', 'multi_crew', 'unknown'].includes(payload?.crew_type)
    ? payload.crew_type
    : inferCrewType(text, 0);

  return {
    hasWebsite: true,
    websiteUrl: target,
    currentSoftware: software.length ? software.join(', ') : null,
    services: services.length ? services.join(', ') : null,
    focusType,
    crewType,
    ownerName: payload?.owner_name || null,
    ownerEmail: payload?.owner_email || null,
    ownerPhone: payload?.owner_phone || null,
    rawTextSample: text.slice(0, 8000),
    error: null,
    scrapeEngine: 'scrapegraph-api',
  };
}

let sgaiClient = null;

async function getClient() {
  const apiKey = process.env.SGAI_API_KEY || process.env.SCRAPEGRAPH_API_KEY;
  if (!apiKey) return null;

  if (!sgaiClient) {
    const mod = await import('scrapegraph-js');
    const factory = mod.ScrapeGraphAI ?? mod.default;
    sgaiClient = typeof factory === 'function' ? factory({ apiKey }) : factory;
  }
  return sgaiClient;
}

export function isScrapeGraphApiConfigured() {
  return Boolean(process.env.SGAI_API_KEY || process.env.SCRAPEGRAPH_API_KEY);
}

export async function scrapeWebsiteWithScrapeGraphApi(url) {
  if (!url || process.env.SCRAPEGRAPH_ENABLED === 'false') return null;
  if (!isScrapeGraphApiConfigured()) return null;

  const target = normalizeUrl(url);

  try {
    const sgai = await getClient();
    if (!sgai) return null;

    const res = await sgai.extract({
      url: target,
      prompt: LANDSCAPING_PROMPT,
    });

    if (res?.status !== 'success') {
      console.warn('[ScrapeGraph API]', res?.error || 'extract failed');
      return null;
    }

    return mapApiData(res.data, target);
  } catch (e) {
    console.warn('[ScrapeGraph API]', e.message);
    return null;
  }
}

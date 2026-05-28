import * as cheerio from 'cheerio';
import { isAllowedByRobots } from './robots.js';
import { rateLimitedFetch } from './rateLimit.js';
import {
  detectSoftware,
  extractOwnerHints,
  extractServices,
  inferCrewType,
  inferFocusType,
} from './estimator.js';
import {
  scrapeWebsiteWithScrapeGraph,
  checkPythonScrapeGraphReady,
} from './scrapegraphScraper.js';
import { scrapeWebsiteWithScrapeGraphApi } from './scrapegraphApi.js';

const FETCH_TIMEOUT_MS = 12000;
const MAX_BODY = 500_000;

async function scrapeWithScrapeGraphAI(url) {
  const mode = process.env.SCRAPEGRAPH_MODE || 'cheerio';

  if (mode === 'cheerio') return null;

  if (mode === 'api') {
    const api = await scrapeWebsiteWithScrapeGraphApi(url);
    if (api) return api;
    return checkPythonScrapeGraphReady() ? scrapeWebsiteWithScrapeGraph(url) : null;
  }

  if (mode === 'python') {
    const local = await scrapeWebsiteWithScrapeGraph(url);
    if (local) return local;
    return scrapeWebsiteWithScrapeGraphApi(url);
  }

  // auto: API if configured, else python if ready
  const api = await scrapeWebsiteWithScrapeGraphApi(url);
  if (api) return api;
  if (checkPythonScrapeGraphReady()) return scrapeWebsiteWithScrapeGraph(url);
  return null;
}

export async function scrapeWebsite(url) {
  if (!url) return emptyResult();

  const aiResult = await scrapeWithScrapeGraphAI(url);
  if (aiResult) return aiResult;

  let target = url.trim();
  if (!/^https?:\/\//i.test(target)) target = `https://${target}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    if (!(await isAllowedByRobots(target))) {
      return { ...emptyResult(), websiteUrl: target, error: 'Blocked by robots.txt' };
    }
    const res = await rateLimitedFetch(target, {
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml',
      },
      redirect: 'follow',
    });

    if (!res.ok) {
      return { ...emptyResult(), error: `HTTP ${res.status}` };
    }

    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('text/html')) {
      return { ...emptyResult(), error: 'Not HTML' };
    }

    const raw = await res.text();
    const html = raw.slice(0, MAX_BODY);
    const $ = cheerio.load(html);
    $('script, style, noscript').remove();
    const text = $('body').text().replace(/\s+/g, ' ').trim();
    const fullText = `${html}\n${text}`;

    const software = detectSoftware(fullText);
    const services = extractServices(text);
    const owner = extractOwnerHints(fullText);

    return {
      hasWebsite: true,
      websiteUrl: target,
      currentSoftware: software.join(', ') || null,
      services: services.join(', ') || null,
      focusType: inferFocusType(text),
      crewType: inferCrewType(text, 0),
      ownerName: owner.name,
      ownerEmail: owner.email,
      ownerPhone: owner.phone,
      rawTextSample: text.slice(0, 8000),
      error: null,
      scrapeEngine: 'cheerio',
    };
  } catch (e) {
    return {
      ...emptyResult(),
      websiteUrl: target,
      error: e.name === 'AbortError' ? 'Timeout' : e.message,
    };
  } finally {
    clearTimeout(timer);
  }
}

function emptyResult() {
  return {
    hasWebsite: false,
    websiteUrl: null,
    currentSoftware: null,
    services: null,
    focusType: 'unknown',
    crewType: 'unknown',
    ownerName: null,
    ownerEmail: null,
    ownerPhone: null,
    rawTextSample: '',
    error: null,
  };
}

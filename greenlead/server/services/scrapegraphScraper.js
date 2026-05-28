import { spawn, spawnSync } from 'child_process';
import { existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import {
  detectSoftware,
  inferCrewType,
  inferFocusType,
} from './estimator.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = join(__dirname, '..', '..');
const PYTHON_SCRIPT = join(PROJECT_ROOT, 'python', 'scrape_website.py');

const DEFAULT_VENV_PYTHON = join(PROJECT_ROOT, '.venv', 'Scripts', 'python.exe');
const DEFAULT_VENV_PYTHON_UNIX = join(PROJECT_ROOT, '.venv', 'bin', 'python');

function resolvePythonExecutable() {
  if (process.env.SCRAPEGRAPH_PYTHON) return process.env.SCRAPEGRAPH_PYTHON;
  if (process.platform === 'win32' && existsSync(DEFAULT_VENV_PYTHON)) {
    return DEFAULT_VENV_PYTHON;
  }
  if (existsSync(DEFAULT_VENV_PYTHON_UNIX)) return DEFAULT_VENV_PYTHON_UNIX;
  return process.platform === 'win32' ? 'python' : 'python3';
}

function normalizeUrl(url) {
  let target = url.trim();
  if (!/^https?:\/\//i.test(target)) target = `https://${target}`;
  return target;
}

function mapScrapeGraphData(data, target) {
  const services = Array.isArray(data?.services)
    ? data.services
    : typeof data?.services === 'string'
      ? data.services.split(',').map((s) => s.trim()).filter(Boolean)
      : [];

  const software = Array.isArray(data?.field_software)
    ? data.field_software
    : detectSoftware(JSON.stringify(data || {}));

  const text = [
    data?.company_description,
    data?.raw_summary,
    services.join(' '),
  ]
    .filter(Boolean)
    .join(' ');

  const focusType = ['residential', 'commercial', 'both', 'unknown'].includes(
    data?.focus_type
  )
    ? data.focus_type
    : inferFocusType(text);

  const crewType = ['single_crew', 'multi_crew', 'unknown'].includes(data?.crew_type)
    ? data.crew_type
    : inferCrewType(text, 0);

  return {
    hasWebsite: true,
    websiteUrl: target,
    currentSoftware: software.length ? software.join(', ') : null,
    services: services.length ? services.join(', ') : null,
    focusType,
    crewType,
    ownerName: data?.owner_name || null,
    ownerEmail: data?.owner_email || null,
    ownerPhone: data?.owner_phone || null,
    rawTextSample: text.slice(0, 8000),
    error: null,
    scrapeEngine: 'scrapegraphai',
  };
}

let pythonReadyCache = null;

export function isPythonScrapeGraphAvailable() {
  return existsSync(PYTHON_SCRIPT);
}

function scrapeGraphMode() {
  return (process.env.SCRAPEGRAPH_MODE || 'cheerio').toLowerCase();
}

/** Quick check: scrapegraphai + bs4 importable in venv */
export function checkPythonScrapeGraphReady({ silent = false } = {}) {
  const mode = scrapeGraphMode();
  if (mode === 'cheerio') {
    pythonReadyCache = false;
    return false;
  }
  if (pythonReadyCache !== null) return pythonReadyCache;
  if (!existsSync(PYTHON_SCRIPT)) {
    pythonReadyCache = false;
    return false;
  }
  const python = resolvePythonExecutable();
  const r = spawnSync(
    python,
    ['-c', 'import bs4; from scrapegraphai.graphs import SmartScraperGraph'],
    { cwd: PROJECT_ROOT, encoding: 'utf8', timeout: 15000, windowsHide: true }
  );
  pythonReadyCache = r.status === 0;
  const warn =
    !pythonReadyCache &&
    !silent &&
    mode !== 'cheerio' &&
    process.env.SCRAPEGRAPH_ENABLED !== 'false';
  if (warn && r.stderr) {
    console.warn('[ScrapeGraphAI] Python not ready:', r.stderr.trim().split('\n').pop());
    console.warn('[ScrapeGraphAI] Use SCRAPEGRAPH_MODE=cheerio in .env (default) or run: npm run fix:python');
  }
  return pythonReadyCache;
}

export async function scrapeWebsiteWithScrapeGraph(url) {
  if (!url) return null;
  if (process.env.SCRAPEGRAPH_ENABLED === 'false') return null;
  if (process.env.SCRAPEGRAPH_MODE === 'cheerio') return null;
  if (!checkPythonScrapeGraphReady()) return null;

  const target = normalizeUrl(url);
  const python = resolvePythonExecutable();
  const timeoutMs = Number(process.env.SCRAPEGRAPH_TIMEOUT_MS) || 120000;

  return new Promise((resolve) => {
    const child = spawn(
      python,
      [PYTHON_SCRIPT, target],
      {
        cwd: PROJECT_ROOT,
        env: { ...process.env },
        windowsHide: true,
      }
    );

    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      child.kill('SIGTERM');
      resolve(null);
    }, timeoutMs);

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      if (code !== 0) {
        console.warn('[ScrapeGraphAI]', stderr.trim() || `exit ${code}`);
        resolve(null);
        return;
      }

      try {
        const line = stdout.trim().split('\n').pop();
        const parsed = JSON.parse(line);
        if (!parsed.ok || !parsed.data) {
          resolve(null);
          return;
        }
        resolve(mapScrapeGraphData(parsed.data, target));
      } catch (e) {
        console.warn('[ScrapeGraphAI] parse error:', e.message);
        resolve(null);
      }
    });

    child.on('error', (err) => {
      clearTimeout(timer);
      console.warn('[ScrapeGraphAI] spawn error:', err.message);
      resolve(null);
    });
  });
}

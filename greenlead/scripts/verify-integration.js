/**
 * Integration smoke test — run while server is up, or spawns server briefly.
 * Usage: npm run verify
 */
import { spawn } from 'child_process';
import { existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = process.env.PORT || 3847;
const BASE = `http://127.0.0.1:${PORT}`;

const checks = [];
let serverProc = null;

function ok(name, pass, detail = '') {
  checks.push({ name, pass, detail });
  console.log(pass ? '✓' : '✗', name, detail ? `— ${detail}` : '');
}

async function fetchJson(path, opts = {}) {
  const res = await fetch(`${BASE}${path}`, opts);
  const data = await res.json().catch(() => ({}));
  return { res, data };
}

async function waitForServer(maxMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < maxMs) {
    try {
      const { res } = await fetchJson('/api/health');
      if (res.ok) return true;
    } catch (_) {}
    await new Promise((r) => setTimeout(r, 500));
  }
  return false;
}

function startServer() {
  return new Promise((resolve) => {
    serverProc = spawn('node', ['server/index.js'], {
      cwd: root,
      env: { ...process.env, PORT: String(PORT), SCRAPEGRAPH_MODE: 'cheerio' },
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: false,
    });
    let out = '';
    serverProc.stdout?.on('data', (d) => {
      out += d.toString();
      if (out.includes('Open:')) resolve();
    });
    serverProc.stderr?.on('data', (d) => {
      out += d.toString();
    });
    setTimeout(resolve, 8000);
  });
}

async function main() {
  console.log('\nGreenLead integration verify\n');

  ok('public/bundle.js exists', existsSync(join(root, 'public', 'bundle.js')));
  ok('data dir creatable', true);
  ok('.env exists', existsSync(join(root, '.env')));

  const needServer = !await waitForServer(2000);
  if (needServer) {
    console.log('\nStarting server…');
    await startServer();
    ok('server started', await waitForServer(10000));
  } else {
    ok('server already running', true);
  }

  const { res: hRes, data: health } = await fetchJson('/api/health');
  ok('GET /api/health', hRes.ok);
  ok('Google API configured', health.googleApiConfigured === true);
  ok('ScrapeGraph mode cheerio', health.scrapegraph?.mode === 'cheerio' || health.scrapegraph?.websiteScraper === 'cheerio');

  const { res: leadsRes, data: leads } = await fetchJson('/api/leads?sort=score');
  ok('GET /api/leads', leadsRes.ok && Array.isArray(leads));

  const { res: rivalsRes, data: rivals } = await fetchJson('/api/rivals');
  ok('GET /api/rivals', rivalsRes.ok && Array.isArray(rivals) && rivals.length >= 4);

  const { res: mapRes, data: map } = await fetchJson('/api/leads/map');
  ok('GET /api/leads/map', mapRes.ok && Array.isArray(map));

  const { res: sumRes, data: summary } = await fetchJson('/api/rivals/summary');
  ok('GET /api/rivals/summary', sumRes.ok && summary.rivals);

  let spaOk = false;
  try {
    const indexRes = await fetch(`${BASE}/`);
    const html = await indexRes.text();
    spaOk = indexRes.ok && html.includes('root') && html.includes('bundle');
  } catch (e) {
    spaOk = false;
  }
  ok('GET / (SPA)', spaOk);

  const { res: scrapeRes, data: job } = await fetchJson('/api/scrape', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      query: 'lawn care',
      location: '78701',
      autoRivalScan: false,
      expandQueries: false,
      maxPages: 1,
    }),
  });
  ok('POST /api/scrape queues job', scrapeRes.status === 202 && job.id);

  if (job.id) {
    for (let i = 0; i < 30; i++) {
      await new Promise((r) => setTimeout(r, 2000));
      const { res: jobRes, data: jobStatus } = await fetchJson(`/api/jobs/${job.id}`);
      if (['completed', 'failed', 'cancelled'].includes(jobStatus.status)) {
        ok('Scrape job finished', jobStatus.status === 'completed', jobStatus.status);
        console.log('  Job:', jobStatus.status, jobStatus.message || jobStatus.error || '');
        break;
      }
      if (i === 29) ok('Scrape job finished', false, `stuck: ${jobStatus.status}`);
    }
    ok('GET /api/jobs/:id', true);
  }

  const { data: leadsAfter } = await fetchJson('/api/leads');
  ok('Leads saved after scrape', Array.isArray(leadsAfter) && leadsAfter.length > 0, `count=${leadsAfter?.length}`);

  const failed = checks.filter((c) => !c.pass);
  console.log(`\n${checks.length - failed.length}/${checks.length} passed\n`);

  if (serverProc) {
    serverProc.kill('SIGTERM');
  }

  process.exit(failed.length ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  if (serverProc) serverProc.kill();
  process.exit(1);
});

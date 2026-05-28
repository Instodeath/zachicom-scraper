/**
 * Repairs .venv: bs4 stack + missing ScrapeGraphAI deps (e.g. langchain-core).
 * For a fresh venv use: npm run setup:python
 */
import { spawnSync } from 'child_process';
import { existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const venvPy =
  process.platform === 'win32'
    ? join(root, '.venv', 'Scripts', 'python.exe')
    : join(root, '.venv', 'bin', 'python');

if (!existsSync(venvPy)) {
  console.error('No .venv found. Run: npm run setup:python');
  process.exit(1);
}

function run(args) {
  const r = spawnSync(venvPy, args, { cwd: root, stdio: 'inherit' });
  if (r.status !== 0) process.exit(r.status ?? 1);
}

run(['-m', 'pip', 'install', '--upgrade', 'pip']);
run(['-m', 'pip', 'install', 'beautifulsoup4', 'lxml', 'html5lib', 'python-dotenv']);
run([
  '-m',
  'pip',
  'install',
  'langchain-core',
  'langchain',
  'html2text',
  'jsonschema',
  'tqdm',
  'python-dotenv',
]);
// Full requirements.txt needs MSVC/Rust on Windows ARM (aiohttp, tiktoken wheels).
const full = spawnSync(venvPy, ['-m', 'pip', 'install', '-r', 'requirements.txt'], {
  cwd: root,
  stdio: 'inherit',
});
if (full.status !== 0) {
  console.warn(
    '\nNote: Full ScrapeGraphAI stack did not install (common on Windows ARM without C++ Build Tools).'
  );
  console.warn('Cheerio mode (SCRAPEGRAPH_MODE=cheerio) and cloud API mode still work.\n');
}

const test = spawnSync(
  venvPy,
  ['-c', 'import bs4; from scrapegraphai.graphs import SmartScraperGraph; print("OK")'],
  { cwd: root, encoding: 'utf8' }
);
if (test.status === 0) {
  console.log('\nScrapeGraphAI Python ready:', test.stdout.trim());
  console.log('Set SCRAPEGRAPH_MODE=python and OPENAI_API_KEY in .env to use it.\n');
} else {
  console.log('\nPartial Python deps installed (bs4 + langchain-core).');
  console.log('For AI scraping on this machine use SCRAPEGRAPH_MODE=cheerio or SCRAPEGRAPH_MODE=api.\n');
}

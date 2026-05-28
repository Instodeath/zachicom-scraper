/**
 * Creates .venv and installs ScrapeGraphAI + beautifulsoup4 (bs4) and Playwright.
 * Windows: tries py -3, python, python3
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

function run(cmd, args, opts = {}) {
  console.log(`> ${cmd} ${args.join(' ')}`);
  const r = spawnSync(cmd, args, { cwd: root, stdio: 'inherit', shell: false, ...opts });
  if (r.status !== 0) {
    throw new Error(`Command failed: ${cmd} ${args.join(' ')}`);
  }
}

function findPython() {
  const candidates =
    process.platform === 'win32'
      ? ['py', 'python', 'python3']
      : ['python3', 'python'];
  for (const cmd of candidates) {
    const args = cmd === 'py' ? ['-3', '--version'] : ['--version'];
    const r = spawnSync(cmd, args, { encoding: 'utf8', shell: cmd === 'py' });
    if (r.status === 0) {
      return cmd === 'py' ? ['py', '-3'] : [cmd];
    }
  }
  return null;
}

const py = findPython();
if (!py) {
  console.error(`
Python not found. Install Python 3.10+ from https://www.python.org/downloads/
Check "Add python.exe to PATH", then run:  npm run setup:python
`);
  process.exit(1);
}

if (!existsSync(venvPy)) {
  run(py[0], [...py.slice(1), '-m', 'venv', '.venv']);
}

const pip = [venvPy, '-m', 'pip'];
run(pip[0], [...pip.slice(1), 'install', '--upgrade', 'pip']);
run(pip[0], [...pip.slice(1), 'install', '-r', 'requirements.txt']);
run(venvPy, ['-m', 'playwright', 'install', 'chromium']);

const test = spawnSync(
  venvPy,
  ['-c', 'import bs4; from scrapegraphai.graphs import SmartScraperGraph; print("OK")'],
  { encoding: 'utf8' }
);
if (test.status === 0) {
  console.log('\nScrapeGraphAI ready:', test.stdout.trim());
  console.log('Add to .env: OPENAI_API_KEY=your_key');
} else {
  console.error('Verify failed:', test.stderr);
  process.exit(1);
}

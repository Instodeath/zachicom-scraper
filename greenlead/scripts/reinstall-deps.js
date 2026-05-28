import { rmSync, existsSync } from 'fs';
import { execSync } from 'child_process';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

console.log('Node', process.version, process.arch, process.platform);
console.log('Removing node_modules and package-lock.json...');

if (existsSync(join(root, 'node_modules'))) {
  rmSync(join(root, 'node_modules'), { recursive: true, force: true });
}
const lock = join(root, 'package-lock.json');
if (existsSync(lock)) rmSync(lock);

console.log('Running npm install...');
execSync('npm install', { cwd: root, stdio: 'inherit' });
console.log('Done. Run: npm run dev');

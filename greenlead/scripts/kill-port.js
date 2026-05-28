import { execSync } from 'child_process';

const port = process.env.PORT || 3847;

try {
  const out = execSync(`netstat -ano | findstr ":${port}"`, { encoding: 'utf8' });
  const pids = new Set();
  for (const line of out.split('\n')) {
    if (!line.includes('LISTENING')) continue;
    const parts = line.trim().split(/\s+/);
    const pid = parts[parts.length - 1];
    if (pid && pid !== '0') pids.add(pid);
  }
  if (!pids.size) {
    console.log(`No process listening on port ${port}.`);
    process.exit(0);
  }
  for (const pid of pids) {
    console.log(`Stopping PID ${pid} on port ${port}...`);
    execSync(`taskkill /PID ${pid} /F`, { stdio: 'inherit' });
  }
  console.log('Done.');
} catch (e) {
  if (e.status === 1) console.log(`Port ${port} is free.`);
  else throw e;
}

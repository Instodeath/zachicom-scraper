import { spawn } from 'child_process';
import * as esbuild from 'esbuild';
import { esbuildOptions } from './esbuild-config.js';

const PORT = process.env.PORT || 3847;

async function build() {
  await esbuild.build(esbuildOptions({ minify: false }));
}

await build();
const ctx = await esbuild.context(esbuildOptions({ minify: false }));
await ctx.watch();

const server = spawn('node', ['server/index.js'], {
  stdio: 'inherit',
  env: { ...process.env, PORT: String(PORT) },
  shell: false,
});

console.log(`\n  GreenLead dev — single port http://localhost:${PORT}\n`);

process.on('SIGINT', () => {
  server.kill();
  process.exit(0);
});

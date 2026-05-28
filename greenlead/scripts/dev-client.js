import * as esbuild from 'esbuild';
import { createServer } from 'http';
import { readFileSync, existsSync } from 'fs';
import { join, dirname, extname } from 'path';
import { fileURLToPath } from 'url';
import { esbuildOptions } from './esbuild-config.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const publicDir = join(root, 'public');
const PORT = 5173;
const API = 'http://127.0.0.1:3847';

const ctx = await esbuild.context(esbuildOptions({ minify: false }));
await ctx.watch();

const mime = {
  '.html': 'text/html',
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.map': 'application/json',
};

function send(res, status, body, contentType = 'text/plain') {
  if (res.headersSent) return;
  res.writeHead(status, { 'Content-Type': contentType });
  res.end(body);
}

createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', `http://localhost:${PORT}`);

    if (url.pathname.startsWith('/api')) {
      const target = `${API}${url.pathname}${url.search}`;
      let body;
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        body = await readBody(req);
      }

      let proxy;
      try {
        proxy = await fetch(target, {
          method: req.method,
          headers: {
            'Content-Type': req.headers['content-type'] || 'application/json',
            Accept: 'application/json',
          },
          body: body?.length ? body : undefined,
          signal: AbortSignal.timeout(300_000),
        });
      } catch (err) {
        const msg =
          err.cause?.code === 'ECONNREFUSED' || err.code === 'ECONNREFUSED'
            ? 'API server not reachable on port 3847. Wait for [0] server to start, or run: npm run kill-port && npm run dev'
            : err.message;
        send(res, 502, JSON.stringify({ error: msg }), 'application/json');
        return;
      }

      const buf = Buffer.from(await proxy.arrayBuffer());
      const ct = proxy.headers.get('content-type') || 'application/json';
      send(res, proxy.status, buf, ct);
      return;
    }

    let filePath = join(publicDir, url.pathname === '/' ? 'index.html' : url.pathname);
    if (!existsSync(filePath)) {
      if (!extname(url.pathname) && existsSync(join(publicDir, 'index.html'))) {
        filePath = join(publicDir, 'index.html');
      } else {
        send(res, 404, 'Not found');
        return;
      }
    }

    const ext = extname(filePath);
    const data = readFileSync(filePath);
    send(res, 200, data, mime[ext] || 'application/octet-stream');
  } catch (e) {
    send(res, 500, e.message || 'Internal error');
  }
}).listen(PORT, () => {
  console.log(`  UI dev server: http://localhost:${PORT}`);
  console.log(`  API proxy → ${API}\n`);
});

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

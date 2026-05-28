import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { existsSync } from 'fs';
import { registerRoutes } from './routes.js';
import { seedCatalogRivals } from './services/rivalScanner.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 3847;
const app = express();

app.use(cors());
app.use(express.json({ limit: '2mb' }));

registerRoutes(app);

seedCatalogRivals().catch((e) => console.warn('Rival catalog:', e.message));

if (process.env.AUTO_PRICING_REFRESH === 'true') {
  import('./services/jobRunner.js').then(({ queueJob }) => queueJob('pricing_refresh', {}));
}

const publicPath = join(__dirname, '..', 'public');
if (existsSync(join(publicPath, 'bundle.js'))) {
  app.use(express.static(publicPath));
  app.get(/^(?!\/api).*/, (req, res) => {
    res.sendFile(join(publicPath, 'index.html'));
  });
}

const server = app.listen(PORT, () => {
  console.log(`\n  GreenLead — Landscaping Lead Scraper`);
  console.log(`  Open: http://localhost:${PORT}\n`);
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`\n  Port ${PORT} in use. Run: npm run kill-port\n`);
    process.exit(1);
  }
  throw err;
});

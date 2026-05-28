/**
 * One-time OAuth setup for "Create Google Doc" export.
 * 1. Create OAuth client (Desktop app) in Google Cloud Console
 * 2. Enable Google Drive API
 * 3. Add http://localhost:3847/api/google/oauth/callback as redirect URI
 * 4. Set GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET in .env
 * 5. Run: npm run setup:google-docs
 */
import http from 'http';
import { readFileSync, writeFileSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, '..');
dotenv.config({ path: join(root, '.env') });

const PORT = Number(process.env.PORT) || 3847;
const REDIRECT = `http://localhost:${PORT}/api/google/oauth/callback`;

async function main() {
  const clientId = process.env.GOOGLE_OAUTH_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_OAUTH_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    console.error('\nMissing GOOGLE_OAUTH_CLIENT_ID or GOOGLE_OAUTH_CLIENT_SECRET in .env\n');
    process.exit(1);
  }

  const { google } = await import('googleapis');
  const oauth2 = new google.auth.OAuth2(clientId, clientSecret, REDIRECT);

  const authUrl = oauth2.generateAuthUrl({
    access_type: 'offline',
    prompt: 'consent',
    scope: ['https://www.googleapis.com/auth/drive.file'],
  });

  console.log('\nGreenLead — Google Docs export setup\n');
  console.log('Open this URL in your browser:\n');
  console.log(authUrl);
  console.log('\nWaiting for authorization...\n');

  const code = await new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const url = new URL(req.url, `http://localhost:${PORT}`);
      if (url.pathname !== '/api/google/oauth/callback') {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const c = url.searchParams.get('code');
      const err = url.searchParams.get('error');
      if (err) {
        res.writeHead(400);
        res.end(`Error: ${err}`);
        reject(new Error(err));
        server.close();
        return;
      }
      if (c) {
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end('<h1>Success!</h1><p>You can close this tab and return to the terminal.</p>');
        resolve(c);
        server.close();
      }
    });
    server.listen(PORT, () => {});
    setTimeout(() => {
      server.close();
      reject(new Error('Timeout — try again'));
    }, 120000);
  });

  const { tokens } = await oauth2.getToken(code);
  if (!tokens.refresh_token) {
    console.warn('No refresh_token — revoke app access at myaccount.google.com/permissions and retry.');
  }

  const envPath = join(root, '.env');
  let env = existsSync(envPath) ? readFileSync(envPath, 'utf8') : '';
  const line = `GOOGLE_OAUTH_REFRESH_TOKEN=${tokens.refresh_token}`;
  if (/GOOGLE_OAUTH_REFRESH_TOKEN=/m.test(env)) {
    env = env.replace(/GOOGLE_OAUTH_REFRESH_TOKEN=.*/m, line);
  } else {
    env += `\n${line}\n`;
  }
  writeFileSync(envPath, env);
  console.log('Saved GOOGLE_OAUTH_REFRESH_TOKEN to .env');
  console.log('Restart GreenLead, then use "Create Google Doc" in the app.\n');
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});

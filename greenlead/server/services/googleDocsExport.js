import { Readable } from 'stream';
import { buildLeadsReportHtml, getReportFilename } from './docsReport.js';

export function isGoogleDocsExportConfigured() {
  return Boolean(
    process.env.GOOGLE_OAUTH_REFRESH_TOKEN &&
      process.env.GOOGLE_OAUTH_CLIENT_ID &&
      process.env.GOOGLE_OAUTH_CLIENT_SECRET
  );
}

function getOAuth2Client() {
  if (!isGoogleDocsExportConfigured()) {
    throw new Error(
      'Google Docs export not configured. Add GOOGLE_OAUTH_CLIENT_ID, GOOGLE_OAUTH_CLIENT_SECRET, and GOOGLE_OAUTH_REFRESH_TOKEN to .env — run: npm run setup:google-docs'
    );
  }
  return {
    clientId: process.env.GOOGLE_OAUTH_CLIENT_ID,
    clientSecret: process.env.GOOGLE_OAUTH_CLIENT_SECRET,
    refreshToken: process.env.GOOGLE_OAUTH_REFRESH_TOKEN,
  };
}

/**
 * Upload HTML to Google Drive as a native Google Doc.
 */
export async function createGoogleDocFromHtml(html, title) {
  const { google } = await import('googleapis');
  const creds = getOAuth2Client();
  const oauth2 = new google.auth.OAuth2(creds.clientId, creds.clientSecret);
  oauth2.setCredentials({ refresh_token: creds.refreshToken });

  const drive = google.drive({ version: 'v3', auth: oauth2 });
  const res = await drive.files.create({
    requestBody: {
      name: title || 'GreenLead Companies Report',
      mimeType: 'application/vnd.google-apps.document',
    },
    media: {
      mimeType: 'text/html',
      body: Readable.from([html]),
    },
    fields: 'id, webViewLink, name',
  });

  return {
    docId: res.data.id,
    url: res.data.webViewLink,
    name: res.data.name,
  };
}

export async function createLeadsGoogleDoc(leads, options = {}) {
  const html = buildLeadsReportHtml(leads, options);
  const title =
    options.title ||
    `GreenLead Report — ${leads.length} companies — ${new Date().toISOString().slice(0, 10)}`;
  return createGoogleDocFromHtml(html, title);
}

export { getReportFilename, buildLeadsReportHtml };

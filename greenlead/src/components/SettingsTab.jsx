import { useEffect, useState } from 'react';
import { api } from '../api';

export default function SettingsTab({ health: healthProp }) {
  const [health, setHealth] = useState(healthProp || null);

  useEffect(() => {
    if (healthProp) setHealth(healthProp);
    else api.health().then(setHealth).catch(() => {});
  }, [healthProp]);

  const sg = health?.scrapegraph;

  return (
    <>
      <header className="page-header">
        <div>
          <h1>Settings & status</h1>
          <p>Live integration status from your running server.</p>
        </div>
      </header>

      <div className="card">
        <h2>System status</h2>
        <div className="detail-row">
          <span className="k">Google Places API</span>
          <span className="v">
            {health?.googleApiConfigured ? (
              <span className="badge badge-green">Connected</span>
            ) : (
              <span className="badge badge-warn">Not configured</span>
            )}
          </span>
        </div>
        <div className="detail-row">
          <span className="k">Website scraper</span>
          <span className="v">{sg?.websiteScraper || sg?.mode || '—'}</span>
        </div>
        <div className="detail-row">
          <span className="k">Python ScrapeGraph</span>
          <span className="v">
            {sg?.pythonReady === true
              ? 'Ready'
              : sg?.mode === 'cheerio' || sg?.pythonReady === null
                ? 'Not used (Cheerio mode)'
                : 'Not ready — run npm run fix:python or use cheerio/api mode'}
          </span>
        </div>
        <div className="detail-row">
          <span className="k">ScrapeGraph cloud API</span>
          <span className="v">{sg?.apiConfigured ? 'Configured' : 'Not set'}</span>
        </div>
        <div className="detail-row">
          <span className="k">Webhook</span>
          <span className="v">{health?.webhookConfigured ? 'Yes' : 'No'}</span>
        </div>
        {sg?.hint && (
          <p style={{ fontSize: '0.85rem', color: 'var(--muted)', marginTop: '0.75rem' }}>{sg.hint}</p>
        )}
      </div>

      <div className="card">
        <h2>Environment (.env)</h2>
        <ul style={{ fontSize: '0.9rem', color: 'var(--muted)', lineHeight: 1.9, paddingLeft: '1.25rem' }}>
          <li><code>GOOGLE_PLACES_API_KEY</code> — required for finding companies</li>
          <li><code>SCRAPEGRAPH_MODE=cheerio</code> — recommended (works on all PCs)</li>
          <li><code>WEBHOOK_URL</code> — optional job-complete notifications</li>
          <li><code>SCRAPE_MAX_PAGES=3</code> — deep search volume</li>
        </ul>
      </div>

      <div className="card">
        <h2>Theme</h2>
        <button
          type="button"
          className="btn btn-ghost"
          onClick={() => {
            const next = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
            document.documentElement.dataset.theme = next;
            localStorage.setItem('theme', next);
          }}
        >
          Toggle light / dark
        </button>
      </div>
    </>
  );
}

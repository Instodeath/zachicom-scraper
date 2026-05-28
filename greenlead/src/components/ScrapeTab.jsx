import { useState, useEffect } from 'react';
import { api } from '../api';
import StateSweep from './StateSweep';
import DocsExport from './DocsExport';
import { getBuiltinScrapeRegions, US_STATES } from '../data/regionsCatalog.js';

const QUICK_CITIES = [
  { city: 'Novi', state: 'MI', label: 'Novi, MI' },
  { city: 'Detroit', state: 'MI', label: 'Detroit, MI' },
  { city: 'Ann Arbor', state: 'MI', label: 'Ann Arbor, MI' },
  { city: 'Austin', state: 'TX', label: 'Austin, TX' },
  { city: 'Phoenix', state: 'AZ', label: 'Phoenix, AZ' },
  { city: 'Denver', state: 'CO', label: 'Denver, CO' },
];

export default function ScrapeTab({ onRefresh, leadCount = 0, onJobStarted }) {
  const [query, setQuery] = useState('landscaping lawn care');
  const [expandedCount, setExpandedCount] = useState(30);
  const [zips, setZips] = useState('');
  const [autoZips, setAutoZips] = useState(true);
  const [zipCount, setZipCount] = useState(10);
  const [zipPreview, setZipPreview] = useState('');
  const [autoRivalScan, setAutoRivalScan] = useState(true);
  const [skipExisting, setSkipExisting] = useState(true);
  const [expandQueries, setExpandQueries] = useState(true);
  const [maxPages, setMaxPages] = useState(3);
  const [importText, setImportText] = useState('');
  const [selectedStates, setSelectedStates] = useState([]);
  const [usStates, setUsStates] = useState(US_STATES);
  const [locationState, setLocationState] = useState('');
  const [city, setCity] = useState('');
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');
  const [jobs, setJobs] = useState([]);

  async function loadJobs() {
    try {
      setJobs(await api.getJobs());
    } catch (_) {}
  }

  useEffect(() => {
    loadJobs();
    const builtin = getBuiltinScrapeRegions();
    setUsStates(builtin.states);
    api.getScrapeRegions().then((d) => {
      if (d.expandedQueryCount) setExpandedCount(d.expandedQueryCount);
      if (d.states?.length) setUsStates(d.states);
    }).catch(() => {});
  }, []);

  function buildLocation() {
    const c = city.trim();
    const st = usStates.find((s) => s.code === locationState);
    if (c && st) return `${c}, ${st.name}`;
    if (st) return st.name;
    return c;
  }

  const [queuedMsg, setQueuedMsg] = useState('');

  async function startJob(fn) {
    setRunning(true);
    setError('');
    setQueuedMsg('');
    try {
      const result = await fn();
      if (result?.id) {
        onJobStarted?.();
        setQueuedMsg('Job started — open the Live Run tab to watch progress and new leads.');
      }
      await loadJobs();
    } catch (err) {
      setError(err.message);
    } finally {
      setRunning(false);
    }
  }

  function applyQuickCity({ city: c, state: st }) {
    setCity(c);
    setLocationState(st);
  }

  return (
    <div className="scrape-page">
      <div className="hero-search card">
        <div className="hero-search-head">
          <h2>Search by city &amp; state</h2>
          <p>
            Same idea as{' '}
            <a href="https://github.com/RemiZacharias/zachicom-scraper" target="_blank" rel="noreferrer">
              zachicom-scraper
            </a>
            : Google Places discovery per area. Pick a city like <strong>Novi</strong> or a whole state like{' '}
            <strong>Michigan</strong>. {leadCount > 0 && <span>{leadCount} leads in database.</span>}
          </p>
        </div>

        <div className="quick-chips">
          <span className="quick-chips-label">Quick picks:</span>
          {QUICK_CITIES.map((q) => (
            <button
              key={q.label}
              type="button"
              className="chip"
              onClick={() => applyQuickCity(q)}
            >
              {q.label}
            </button>
          ))}
          <button
            type="button"
            className="chip chip-state"
            onClick={() => { setCity(''); setLocationState('MI'); }}
          >
            All Michigan
          </button>
        </div>

        <form
          className="hero-form"
          onSubmit={(e) => {
            e.preventDefault();
            startJob(() =>
              api.scrape(
                query,
                buildLocation(),
                autoRivalScan,
                expandQueries,
                maxPages,
                selectedStates.length ? selectedStates : undefined,
                skipExisting
              )
            );
          }}
        >
          <div className="hero-fields">
            <div className="field-grow">
              <label>City</label>
              <input
                id="search-city"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="Novi"
              />
            </div>
            <div className="field-state">
              <label htmlFor="search-state">State</label>
              <select
                id="search-state"
                value={locationState}
                onChange={(e) => setLocationState(e.target.value)}
              >
                <option value="">State…</option>
                {usStates.map((s) => (
                  <option key={s.code} value={s.code}>
                    {s.name} ({s.code})
                  </option>
                ))}
              </select>
            </div>
            <div className="field-grow">
              <label>Industry search</label>
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="landscaping lawn care" />
            </div>
          </div>
          {buildLocation() && (
            <p className="location-preview">
              Searching in: <strong>{buildLocation()}</strong>
            </p>
          )}
          <label className="checkbox-row">
            <input type="checkbox" checked={expandQueries} onChange={(e) => setExpandQueries(e.target.checked)} />
            <strong>Deep search</strong> — run {expandedCount}+ query types (lawn, hardscape, irrigation, trees, snow, HOA, etc.) + multiple Google pages
          </label>
          {expandQueries && (
            <div style={{ marginBottom: '0.75rem' }}>
              <label>Google result pages per query (20 companies each)</label>
              <select value={maxPages} onChange={(e) => setMaxPages(Number(e.target.value))}>
                <option value={1}>1 page (~20 per query)</option>
                <option value={2}>2 pages (~40 per query)</option>
                <option value={3}>3 pages (~60 per query)</option>
                <option value={5}>5 pages (~100 per query)</option>
              </select>
            </div>
          )}
          <label className="checkbox-row">
            <input type="checkbox" checked={autoRivalScan} onChange={(e) => setAutoRivalScan(e.target.checked)} />
            Detect competitor software after scrape (updates live in the feed)
          </label>
          <label className="checkbox-row">
            <input type="checkbox" checked={skipExisting} onChange={(e) => setSkipExisting(e.target.checked)} />
            <strong>Skip already scanned</strong> — ignore companies already in your leads (faster, saves API credits)
          </label>
          {selectedStates.length > 0 && (
            <p style={{ fontSize: '0.8rem', color: 'var(--accent)' }}>
              + also searching {selectedStates.length} state{selectedStates.length === 1 ? '' : 's'} below
            </p>
          )}
          {queuedMsg && <div className="alert alert-info">{queuedMsg}</div>}
          {error && <div className="alert alert-warn">{error}</div>}
          <button type="submit" className="btn btn-primary btn-lg" disabled={running}>
            {running ? 'Starting…' : `Scrape ${buildLocation() || 'area'}`}
          </button>
        </form>
      </div>

      <DocsExport />

      <StateSweep
        query={query}
        autoRivalScan={autoRivalScan}
        expandQueries={expandQueries}
        maxPages={maxPages}
        running={running}
        onStartJob={startJob}
        selectedStates={selectedStates}
        onSelectedStatesChange={setSelectedStates}
        useAutoZips={autoZips}
        zipCount={zipCount}
        skipExisting={skipExisting}
      />

      <div className="card">
        <h2>Territory mode (ZIP search)</h2>
        <p style={{ fontSize: '0.85rem', color: 'var(--muted)', marginTop: 0 }}>
          Each ZIP runs a full deep search. With <strong>auto ZIPs</strong>, random ZIPs are picked across
          your selected state (e.g. Michigan) — no need to look them up.
        </p>

        <label className="checkbox-row">
          <input type="checkbox" checked={autoZips} onChange={(e) => setAutoZips(e.target.checked)} />
          <strong>Auto-pick random ZIPs</strong> from search area (state dropdown or state sweep)
        </label>

        {autoZips && (
          <div style={{ marginBottom: '0.75rem' }}>
            <label>ZIPs per state / area</label>
            <select value={zipCount} onChange={(e) => setZipCount(Number(e.target.value))}>
              <option value={5}>5 random ZIPs</option>
              <option value={10}>10 random ZIPs</option>
              <option value={15}>15 random ZIPs</option>
              <option value={20}>20 random ZIPs</option>
              <option value={30}>30 random ZIPs</option>
            </select>
          </div>
        )}

        <label>ZIP codes (optional if auto ZIPs on)</label>
        <textarea
          value={zips}
          onChange={(e) => setZips(e.target.value)}
          placeholder={autoZips ? 'Leave empty to auto-fill from state, or paste your own…' : '78701, 78702, 78703'}
          rows={3}
        />

        <div className="toolbar" style={{ marginTop: '0.5rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-ghost"
            disabled={running}
            onClick={async () => {
              try {
                const states =
                  selectedStates.length > 0
                    ? selectedStates
                    : locationState
                      ? [locationState]
                      : [];
                const data = await api.sampleZips({
                  states: states.join(','),
                  stateCode: locationState,
                  city,
                  location: buildLocation(),
                  count: zipCount,
                });
                setZips(data.zips.join(', '));
                setZipPreview(data.description);
              } catch (e) {
                alert(e.message);
              }
            }}
          >
            Preview random ZIPs
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={
              running ||
              (!autoZips && !zips.trim()) ||
              (autoZips && !zips.trim() && !locationState && selectedStates.length === 0)
            }
            onClick={() =>
              startJob(() => {
                const manual = zips.split(/[\s,;]+/).filter(Boolean);
                const states =
                  selectedStates.length > 0
                    ? selectedStates
                    : locationState
                      ? [locationState]
                      : [];
                return api.territoryScrape(manual, query, {
                  autoRivalScan,
                  expandQueries,
                  maxPages,
                  autoZips: autoZips && manual.length === 0,
                  zipCount,
                  states,
                  location: buildLocation(),
                  city,
                  stateCode: locationState,
                  skipExisting,
                });
              })
            }
          >
            Scrape ZIP territory
          </button>
        </div>
        {zipPreview && (
          <p style={{ fontSize: '0.8rem', color: 'var(--accent)', marginTop: '0.5rem' }}>{zipPreview}</p>
        )}
        <p style={{ fontSize: '0.8rem', color: 'var(--muted)', marginTop: '0.5rem' }}>
          Pick <strong>Michigan</strong> in the state dropdown (or add states in state sweep), enable auto ZIPs, then scrape.
        </p>
      </div>

      <div className="card">
        <h2>Get more companies</h2>
        <ul style={{ fontSize: '0.9rem', color: 'var(--muted)', lineHeight: 1.8, paddingLeft: '1.25rem' }}>
          <li>Turn on <strong>Deep search</strong> (default) — {expandedCount}+ industry queries per area</li>
          <li>Add custom terms in <code>.env</code>: <code>SCRAPE_EXTRA_QUERIES=pool landscaping|artificial turf</code></li>
          <li>Use a <strong>city + state</strong> (e.g. &quot;Phoenix AZ&quot;) or just a <strong>state</strong> (TX, Florida)</li>
          <li><strong>State sweep</strong> — select multiple states or a region (Southwest, Sun Belt, etc.)</li>
          <li><strong>Territory mode</strong> — paste many ZIP codes; each runs its own search</li>
          <li>More pages = more results but higher Google API cost</li>
        </ul>
      </div>

      <div className="card">
        <h2>CSV import (company names)</h2>
        <label>One company name per line</label>
        <textarea
          value={importText}
          onChange={(e) => setImportText(e.target.value)}
          placeholder="Acme Lawn Care&#10;Green Valley Landscaping"
          rows={4}
        />
        <button
          type="button"
          className="btn btn-ghost"
          disabled={running || !importText.trim()}
          onClick={() =>
            startJob(() =>
              api.importLeads(
                importText.split('\n').map((s) => s.trim()).filter(Boolean),
                buildLocation()
              )
            )
          }
        >
          Import & enrich
        </button>
      </div>

      {jobs.length > 0 && (
        <div className="card">
          <h2>Recent jobs</h2>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>When</th>
                  <th>Query</th>
                  <th>Status</th>
                  <th>Leads</th>
                </tr>
              </thead>
              <tbody>
                {jobs.slice(0, 8).map((j) => (
                  <tr key={j.id}>
                    <td className="mono">{j.created_at?.slice(0, 16)}</td>
                    <td>{j.query}</td>
                    <td>{j.status}</td>
                    <td>{j.leads_found}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

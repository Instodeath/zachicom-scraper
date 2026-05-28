import { useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import { getBuiltinScrapeRegions, US_STATES } from '../data/regionsCatalog.js';

export default function StateSweep({
  query,
  autoRivalScan,
  expandQueries,
  maxPages,
  running,
  onStartJob,
  selectedStates = [],
  onSelectedStatesChange,
  useAutoZips = false,
  zipCount = 8,
  skipExisting = true,
}) {
  const builtin = getBuiltinScrapeRegions();
  const [states, setStates] = useState(builtin.states.length ? builtin.states : US_STATES);
  const [regions, setRegions] = useState(builtin.regions);
  const [pickState, setPickState] = useState('');
  const [pickRegion, setPickRegion] = useState('');
  const selected = useMemo(() => new Set(selectedStates), [selectedStates]);

  useEffect(() => {
    setStates(builtin.states);
    setRegions(builtin.regions);
    api.getScrapeRegions().then((data) => {
      if (data.states?.length) setStates(data.states);
      if (data.regions?.length) setRegions(data.regions);
    }).catch(() => {});
  }, []);

  const stateOptions = useMemo(
    () => states.filter((s) => !selected.has(s.code)),
    [states, selected]
  );

  function setSelected(nextSet) {
    onSelectedStatesChange?.([...nextSet]);
  }

  function addState(code) {
    if (!code || selected.has(code)) return;
    const next = new Set(selected);
    next.add(code);
    setSelected(next);
    setPickState('');
  }

  function removeState(code) {
    const next = new Set(selected);
    next.delete(code);
    setSelected(next);
  }

  function applyRegion(regionKey) {
    const region = regions.find((r) => r.key === regionKey);
    if (!region) return;
    const next = new Set(selected);
    for (const code of region.codes) next.add(code);
    setSelected(next);
    setPickRegion('');
  }

  function selectAll() {
    setSelected(new Set(states.map((s) => s.code)));
  }

  function clearAll() {
    setSelected(new Set());
  }

  const codes = [...selected];
  const nameByCode = Object.fromEntries(states.map((s) => [s.code, s.name]));

  return (
    <div className="card">
      <h2>State sweep (broad search)</h2>
      <p style={{ fontSize: '0.85rem', color: 'var(--muted)', marginTop: 0 }}>
        Runs a full deep search in each selected state (e.g. &quot;landscaping in Texas, United States&quot;).
        Much wider than a single city — best for filling your pipeline by state.
      </p>

      <div className="grid-2" style={{ marginBottom: '0.75rem' }}>
        <div>
          <label htmlFor="state-pick">Add state</label>
          <select
            id="state-pick"
            value={pickState}
            disabled={running || stateOptions.length === 0}
            onChange={(e) => {
              const code = e.target.value;
              if (code) addState(code);
            }}
          >
            <option value="">
              {stateOptions.length === 0 ? 'All states selected' : 'Choose a state…'}
            </option>
            {stateOptions.map((s) => (
              <option key={s.code} value={s.code}>
                {s.name} ({s.code})
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="region-pick">Add region</label>
          <select
            id="region-pick"
            value={pickRegion}
            disabled={running}
            onChange={(e) => {
              const key = e.target.value;
              setPickRegion(key);
              if (key) applyRegion(key);
            }}
          >
            <option value="">Choose a region…</option>
            {regions.map((r) => (
              <option key={r.key} value={r.key}>
                {r.label} ({r.codes.length} states)
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="toolbar" style={{ flexWrap: 'wrap', gap: '0.35rem', marginBottom: '0.75rem' }}>
        <button type="button" className="btn btn-sm btn-ghost" disabled={running} onClick={selectAll}>
          Select all states
        </button>
        <button type="button" className="btn btn-sm btn-ghost" disabled={running || codes.length === 0} onClick={clearAll}>
          Clear all
        </button>
      </div>

      {codes.length > 0 && (
        <div className="selected-states" style={{ marginBottom: '0.75rem' }}>
          {codes.map((code) => (
            <span key={code} className="state-tag">
              {nameByCode[code] || code}
              <button
                type="button"
                className="state-tag-remove"
                aria-label={`Remove ${code}`}
                disabled={running}
                onClick={() => removeState(code)}
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}

      <p style={{ fontSize: '0.8rem', color: 'var(--muted)', margin: '0.75rem 0' }}>
        {codes.length} state{codes.length === 1 ? '' : 's'} selected
        {codes.length > 5 && ' — large runs use many Google API credits; start with one region.'}
      </p>

      <button
        type="button"
        className="btn btn-primary"
        disabled={running || codes.length === 0}
        onClick={() =>
          onStartJob(() =>
            api.stateScrape(codes, query, {
              autoRivalScan,
              expandQueries,
              maxPages,
              useAutoZips,
              zipCount,
              skipExisting,
            })
          )
        }
      >
        Scrape {codes.length || ''} state{codes.length === 1 ? '' : 's'}
      </button>
    </div>
  );
}

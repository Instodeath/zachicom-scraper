import { useState } from 'react';
import { api } from '../api';

const SALES_STATUSES = ['', 'new', 'contacted', 'demo', 'won', 'lost'];
const FOCUS_TYPES = ['', 'residential', 'commercial', 'mixed', 'unknown'];

const DEFAULT_FILTERS = {
  state: '',
  city: '',
  salesStatus: '',
  focusType: '',
  noRival: false,
  hasRival: false,
  hasPhone: false,
  hasWebsite: false,
  switchOnly: false,
  minScore: 0,
  minCrews: 0,
  maxGoogleRating: '',
};

export { DEFAULT_FILTERS };

export function applyLeadFilters(leads, filters, stateFilterName = '') {
  let list = leads;
  if (filters.state) {
    const wantName = stateFilterName.toLowerCase();
    const wantCode = filters.state.toUpperCase();
    list = list.filter((l) => {
      const ls = l.state?.trim() || '';
      return (
        ls.toLowerCase() === wantName ||
        ls.toUpperCase() === wantCode ||
        ls.toLowerCase() === filters.state.toLowerCase()
      );
    });
  }
  if (filters.city.trim()) {
    const c = filters.city.trim().toLowerCase();
    list = list.filter((l) => l.city?.toLowerCase().includes(c));
  }
  if (filters.salesStatus) {
    list = list.filter((l) => (l.sales_status || 'new') === filters.salesStatus);
  }
  if (filters.focusType) {
    list = list.filter((l) => (l.focus_type || 'unknown') === filters.focusType);
  }
  if (filters.noRival) {
    list = list.filter((l) => !l.rival_automation && l.rival_manual_override !== 1);
  }
  if (filters.hasRival) {
    list = list.filter(
      (l) => l.rival_automation || l.rival_manual_override === 1
    );
  }
  if (filters.hasPhone) list = list.filter((l) => l.phone);
  if (filters.hasWebsite) list = list.filter((l) => l.has_website === 1 || l.website_url);
  if (filters.switchOnly) {
    list = list.filter((l) => {
      const hasRival =
        l.rival_manual_override === 1 ||
        (l.rival_manual_override !== 0 && l.rival_automation);
      return hasRival && Number(l.google_rating || 5) <= 3;
    });
  }
  if (filters.minScore > 0) {
    list = list.filter((l) => (Number(l.lead_score) || 0) >= filters.minScore);
  }
  if (filters.minCrews > 0) {
    list = list.filter((l) => (Number(l.crew_count_estimate) || 0) >= filters.minCrews);
  }
  if (filters.maxGoogleRating !== '' && filters.maxGoogleRating != null) {
    const max = Number(filters.maxGoogleRating);
    list = list.filter((l) => {
      const r = l.google_rating;
      if (r == null) return true;
      return Number(r) <= max;
    });
  }
  return list;
}

export default function LeadsFiltersBar({
  filters,
  onChange,
  usStates,
  exportParams,
  onRefresh,
  onReset,
}) {
  const [actionsOpen, setActionsOpen] = useState(false);

  function set(key, value) {
    onChange({ ...filters, [key]: value });
  }

  const activeCount = Object.entries(filters).filter(([k, v]) => {
    if (k === 'minScore' || k === 'minCrews') return v > 0;
    if (typeof v === 'boolean') return v;
    return v !== '' && v != null;
  }).length;

  return (
    <div className="leads-filters card">
      <div className="leads-filters-head">
        <h2 className="leads-filters-title">Filters</h2>
        {activeCount > 0 && (
          <span className="badge badge-blue">{activeCount} active</span>
        )}
        <div className="leads-filters-head-actions">
          <button type="button" className="btn btn-sm btn-ghost" onClick={onReset}>
            Clear all
          </button>
          <div className="leads-actions-wrap">
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              onClick={() => setActionsOpen((o) => !o)}
              aria-expanded={actionsOpen}
            >
              Actions ▾
            </button>
            {actionsOpen && (
              <div className="leads-actions-menu">
                <button
                  type="button"
                  onClick={() => {
                    api.scanAllRivals().catch((e) => alert(e.message));
                    setActionsOpen(false);
                  }}
                >
                  Scan all rivals
                </button>
                <button type="button" onClick={() => { api.dedupe().catch((e) => alert(e.message)); setActionsOpen(false); }}>
                  Dedupe
                </button>
                <button
                  type="button"
                  onClick={() => {
                    api.recalcEstimates().then(() => onRefresh?.()).catch((e) => alert(e.message));
                    setActionsOpen(false);
                  }}
                >
                  Recalc scores
                </button>
                <hr />
                <button type="button" onClick={() => api.exportCsv(exportParams)}>Export CSV</button>
                <button type="button" onClick={() => api.exportOutreach(exportParams)}>Outreach CSV</button>
                <button type="button" onClick={() => api.exportGoogleDocs(exportParams)}>Google Docs (HTML)</button>
                <button type="button" onClick={() => api.exportHubspot(exportParams)}>HubSpot CSV</button>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="leads-filters-grid">
        <label>
          State
          <select value={filters.state} onChange={(e) => set('state', e.target.value)}>
            <option value="">All states</option>
            {usStates.map((s) => (
              <option key={s.code} value={s.code}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          City contains
          <input
            type="text"
            value={filters.city}
            onChange={(e) => set('city', e.target.value)}
            placeholder="Austin, Novi…"
          />
        </label>
        <label>
          Sales status
          <select value={filters.salesStatus} onChange={(e) => set('salesStatus', e.target.value)}>
            <option value="">Any</option>
            {SALES_STATUSES.filter(Boolean).map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </label>
        <label>
          Focus
          <select value={filters.focusType} onChange={(e) => set('focusType', e.target.value)}>
            <option value="">Any</option>
            {FOCUS_TYPES.filter(Boolean).map((f) => (
              <option key={f} value={f}>{f}</option>
            ))}
          </select>
        </label>
        <label>
          Min score
          <input
            type="number"
            min={0}
            max={100}
            value={filters.minScore}
            onChange={(e) => set('minScore', Number(e.target.value) || 0)}
          />
        </label>
        <label>
          Min crews
          <input
            type="number"
            min={0}
            value={filters.minCrews}
            onChange={(e) => set('minCrews', Number(e.target.value) || 0)}
          />
        </label>
        <label>
          Max Google ★
          <input
            type="number"
            min={0}
            max={5}
            step={0.1}
            value={filters.maxGoogleRating}
            onChange={(e) => set('maxGoogleRating', e.target.value)}
            placeholder="Any"
          />
        </label>
      </div>

      <div className="leads-filters-checks">
        <label className="checkbox-row inline-check">
          <input type="checkbox" checked={filters.noRival} onChange={(e) => set('noRival', e.target.checked)} />
          No rival software
        </label>
        <label className="checkbox-row inline-check">
          <input type="checkbox" checked={filters.hasRival} onChange={(e) => set('hasRival', e.target.checked)} />
          Has rival software
        </label>
        <label className="checkbox-row inline-check">
          <input type="checkbox" checked={filters.hasPhone} onChange={(e) => set('hasPhone', e.target.checked)} />
          Has phone
        </label>
        <label className="checkbox-row inline-check">
          <input type="checkbox" checked={filters.hasWebsite} onChange={(e) => set('hasWebsite', e.target.checked)} />
          Has website
        </label>
        <label className="checkbox-row inline-check">
          <input type="checkbox" checked={filters.switchOnly} onChange={(e) => set('switchOnly', e.target.checked)} />
          Switch opportunity
        </label>
      </div>
    </div>
  );
}

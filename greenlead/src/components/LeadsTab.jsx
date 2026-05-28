import { useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import ScoreBreakdown from './ScoreBreakdown';
import RivalLinks from './RivalLinks';
import LeadsLiveTable from './LeadsLiveTable';
import LeadsStatsBar from './LeadsStatsBar';
import LeadsFiltersBar, { DEFAULT_FILTERS, applyLeadFilters } from './LeadsFiltersBar';
import { US_STATES } from '../data/regionsCatalog.js';

const STATUSES = ['new', 'contacted', 'demo', 'won', 'lost'];

function fmtMoney(n) {
  if (n == null) return '—';
  return `$${Number(n).toLocaleString()}`;
}

function confBadge(c) {
  if (!c) return null;
  const cls = c === 'high' ? 'badge-green' : c === 'medium' ? 'badge-blue' : 'badge';
  return <span className={`badge ${cls}`}>{c}</span>;
}

export default function LeadsTab({ leads, onRefresh }) {
  const [selected, setSelected] = useState(null);
  const [detail, setDetail] = useState(null);
  const [filters, setFilters] = useState({ ...DEFAULT_FILTERS });
  const [usStates, setUsStates] = useState(US_STATES);

  useEffect(() => {
    api.getScrapeRegions().then((d) => {
      if (d.states?.length) setUsStates(d.states);
    }).catch(() => {});
  }, []);

  const stateFilterName = useMemo(() => {
    if (!filters.state) return '';
    const hit = usStates.find((s) => s.code === filters.state || s.name === filters.state);
    return hit?.name || filters.state;
  }, [filters.state, usStates]);

  const filtered = useMemo(
    () => applyLeadFilters(leads, filters, stateFilterName),
    [leads, filters, stateFilterName]
  );

  const exportParams = filters.state ? { state: stateFilterName } : {};

  async function openLead(lead) {
    setSelected(lead.id);
    try {
      setDetail(await api.getLead(lead.id));
    } catch {
      setDetail(lead);
    }
  }

  async function saveField(id, patch) {
    await api.updateLead(id, patch);
    const d = await api.getLead(id);
    setDetail(d);
    onRefresh();
  }

  return (
    <div className="leads-page">
      <LeadsStatsBar leads={filtered} totalInDb={leads.length} />

      <LeadsFiltersBar
        filters={filters}
        onChange={setFilters}
        usStates={usStates}
        exportParams={exportParams}
        onRefresh={onRefresh}
        onReset={() => setFilters({ ...DEFAULT_FILTERS })}
      />

      <div className="leads-layout">
        <LeadsLiveTable rows={filtered} selectedId={selected} onSelect={openLead} />

        {detail && (
          <aside className="detail-drawer">
            <button
              type="button"
              className="drawer-close"
              onClick={() => {
                setDetail(null);
                setSelected(null);
              }}
              aria-label="Close"
            >
              ×
            </button>
            <h2 className="drawer-title">{detail.company_name}</h2>
            <p className="drawer-sub">
              Score <strong>{detail.lead_score ?? '—'}</strong>/100
              {detail.switchOpportunity && <span className="badge badge-warn">Switch opp</span>}
            </p>

            <ScoreBreakdown explanation={detail.scoreExplanation} />

            <div className="drawer-section">
              <label>Sales status</label>
              <select
                value={detail.sales_status || 'new'}
                onChange={(e) => saveField(detail.id, { sales_status: e.target.value })}
              >
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div className="drawer-actions">
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={() =>
                  api.scanLeadRivals(detail.id).then((r) => {
                    setDetail({ ...r.lead, linkedRivals: r.linkedRivals });
                    onRefresh();
                  })
                }
              >
                Scan rivals
              </button>
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                onClick={() => api.rescrape(detail.id).then((l) => {
                  setDetail(l);
                  onRefresh();
                })}
              >
                Re-scrape
              </button>
            </div>

            <div className="drawer-grid">
              <DetailRow label="Phone" value={detail.phone} />
              <DetailRow label="Email" value={detail.owner_email} />
              <DetailRow label="City" value={[detail.city, detail.state].filter(Boolean).join(', ')} />
              <DetailRow
                label="Crews"
                value={detail.crew_count_estimate != null ? `~${detail.crew_count_estimate}` : null}
              />
              <DetailRow
                label="Employees"
                value={detail.employee_count_estimate != null ? `~${detail.employee_count_estimate}` : null}
              />
              <DetailRow label="Profit/mo" value={fmtMoney(detail.monthly_profit_estimate)} />
              <DetailRow label="Software" value={detail.current_software} />
              <DetailRow
                label="Google"
                value={detail.google_rating != null ? `★ ${detail.google_rating}` : null}
              />
              <DetailRow label="Website" value={detail.website_url} />
            </div>

            {detail.linkedRivals?.length > 0 && (
              <div className="drawer-section">
                <h3>Competitor software</h3>
                {detail.linkedRivals.map((r) => (
                  <div key={r.id} className="rival-card">
                    <strong>{r.automation_product}</strong> {confBadge(r.confidence)}
                    <RivalLinks rival={r} />
                  </div>
                ))}
              </div>
            )}

            <label>Notes</label>
            <textarea
              defaultValue={detail.notes || ''}
              onBlur={(e) => saveField(detail.id, { notes: e.target.value })}
              rows={3}
            />

            <button
              type="button"
              className="btn btn-danger btn-sm"
              style={{ marginTop: '1rem' }}
              onClick={async () => {
                if (!confirm('Delete this lead?')) return;
                await api.deleteLead(detail.id);
                setDetail(null);
                setSelected(null);
                onRefresh();
              }}
            >
              Delete lead
            </button>
          </aside>
        )}
      </div>
    </div>
  );
}

function DetailRow({ label, value }) {
  if (!value) return null;
  return (
    <div className="detail-row">
      <span className="k">{label}</span>
      <span className="v">{value}</span>
    </div>
  );
}

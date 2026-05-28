import { useState, useEffect } from 'react';
import { api } from '../api';

export default function RivalsTab({ rivals, leads, onRefresh }) {
  const [summary, setSummary] = useState(null);

  useEffect(() => {
    api.getRivalsSummary().then(setSummary).catch(() => {});
  }, [rivals.length, leads.length]);

  const list = summary?.rivals || rivals;
  const withLeads = list.filter((r) => (r.lead_count || 0) > 0);

  return (
    <>
      <header className="page-header">
        <div>
          <h1>Rival Companies</h1>
          <p>Auto-detected from lead websites — Jobber, LMN, Aspire, and more.</p>
        </div>
        <div className="toolbar">
          <button type="button" className="btn btn-primary" onClick={() => api.scanAllRivals({ refreshPricing: true }).then(onRefresh)}>
            Scan all leads
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => api.refreshPricing().then(onRefresh)}>
            Refresh rival pricing
          </button>
        </div>
      </header>

      <div className="card">
        <h2>On your leads</h2>
        {withLeads.length === 0 ? (
          <p className="empty" style={{ padding: '1rem' }}>Run a rival scan from Leads or Scraper tab.</p>
        ) : (
          withLeads.map((r) => (
            <div key={r.id} className="rival-card">
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <h3>{r.company_name}</h3>
                <span className="badge badge-warn">{r.lead_count} leads</span>
              </div>
              <p>{r.services_offered}</p>
              {r.website_url && (
                <a href={r.website_url} target="_blank" rel="noreferrer" style={{ color: 'var(--blue)', fontSize: '0.85rem' }}>
                  {r.website_url.replace(/^https?:\/\//, '')}
                </a>
              )}
              <p><strong>Pricing:</strong> {r.pricing_notes || '—'}</p>
              <p style={{ fontSize: '0.8rem', color: 'var(--muted)' }}>{r.weaknesses}</p>
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => api.getBattlecard(r.automation_product).then((b) => alert(`Battlecard: ${r.automation_product}\n\n${b.battlecard?.your_pitch || ''}\n\nVs strengths: ${b.battlecard?.strengths}\nWeaknesses: ${b.battlecard?.weaknesses}`))}>
                View battlecard
              </button>
            </div>
          ))
        )}
      </div>

      <div className="card">
        <h2>Full catalog</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>Product</th><th>Leads</th><th>Market</th></tr>
            </thead>
            <tbody>
              {list.map((r) => (
                <tr key={r.id}>
                  <td>{r.automation_product}</td>
                  <td>{r.lead_count || 0}</td>
                  <td style={{ fontSize: '0.8rem' }}>{r.target_market}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}

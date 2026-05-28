import { useMemo } from 'react';

function fmtMoney(n) {
  if (n == null) return '—';
  return `$${Number(n).toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
}

export function computeLeadStats(leads) {
  const n = leads.length;
  const hot = leads.filter((l) => Number(l.lead_score) >= 75).length;
  const withPhone = leads.filter((l) => l.phone).length;
  const noRival = leads.filter(
    (l) => !l.rival_automation && l.rival_manual_override !== 1
  ).length;
  const avg = n
    ? Math.round(leads.reduce((s, l) => s + (Number(l.lead_score) || 0), 0) / n)
    : 0;
  const profit = leads.reduce((s, l) => s + (Number(l.monthly_profit_estimate) || 0), 0);
  return { n, hot, withPhone, noRival, avg, profit };
}

export default function LeadsStatsBar({ leads, totalInDb }) {
  const stats = useMemo(() => computeLeadStats(leads), [leads]);
  const poolLabel =
    totalInDb != null && totalInDb !== leads.length
      ? `${leads.length} of ${totalInDb} in view`
      : `${leads.length} shown`;

  return (
    <div className="leads-stats-bar" role="region" aria-label="Lead statistics">
      <span className="leads-stats-pool">{poolLabel}</span>
      <div className="leads-stats-grid">
        <div className="leads-stat">
          <span className="leads-stat-val">{stats.n}</span>
          <span className="leads-stat-lbl">Matching</span>
        </div>
        <div className="leads-stat">
          <span className="leads-stat-val">{stats.hot}</span>
          <span className="leads-stat-lbl">Hot (75+)</span>
        </div>
        <div className="leads-stat">
          <span className="leads-stat-val">{stats.avg || '—'}</span>
          <span className="leads-stat-lbl">Avg score</span>
        </div>
        <div className="leads-stat">
          <span className="leads-stat-val">{stats.withPhone}</span>
          <span className="leads-stat-lbl">With phone</span>
        </div>
        <div className="leads-stat">
          <span className="leads-stat-val">{stats.noRival}</span>
          <span className="leads-stat-lbl">No rival SW</span>
        </div>
        <div className="leads-stat leads-stat-wide">
          <span className="leads-stat-val">{fmtMoney(stats.profit)}</span>
          <span className="leads-stat-lbl">Est. profit / mo</span>
        </div>
      </div>
    </div>
  );
}

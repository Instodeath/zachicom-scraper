import { useMemo } from 'react';

function fmtMoney(n) {
  if (n == null) return '—';
  return `$${Number(n).toLocaleString()}`;
}

export default function AppHeader({ leads = [], title, subtitle, isLive = false, hideStats = false }) {
  const stats = useMemo(() => {
    const n = leads.length;
    const hot = leads.filter((l) => Number(l.lead_score) >= 75).length;
    const withPhone = leads.filter((l) => l.phone).length;
    const avg = n
      ? Math.round(leads.reduce((s, l) => s + (Number(l.lead_score) || 0), 0) / n)
      : 0;
    const profit = leads.reduce((s, l) => s + (Number(l.monthly_profit_estimate) || 0), 0);
    return { n, hot, withPhone, avg, profit };
  }, [leads]);

  return (
    <header className="app-topbar">
      <div className="app-topbar-brand">
        <span className="app-topbar-logo">GL</span>
        <div>
          <h1 className="app-topbar-title">{title || 'GreenLead'}</h1>
          {subtitle && <p className="app-topbar-sub">{subtitle}</p>}
        </div>
      </div>
      {!hideStats && (
      <div className="app-topbar-stats">
        <div className="topbar-stat">
          <span className="topbar-stat-val">{stats.n}</span>
          <span className="topbar-stat-lbl">Total leads</span>
        </div>
        <div className="topbar-stat">
          <span className="topbar-stat-val">{stats.hot}</span>
          <span className="topbar-stat-lbl">Hot (75+)</span>
        </div>
        <div className="topbar-stat">
          <span className="topbar-stat-val">{stats.avg || '—'}</span>
          <span className="topbar-stat-lbl">Avg score</span>
        </div>
        <div className="topbar-stat">
          <span className="topbar-stat-val">{stats.withPhone}</span>
          <span className="topbar-stat-lbl">With phone</span>
        </div>
        <div className="topbar-stat topbar-stat-wide">
          <span className="topbar-stat-val">{fmtMoney(stats.profit)}</span>
          <span className="topbar-stat-lbl">Est. profit / mo</span>
        </div>
      </div>
      )}
      <span
        className={`live-pulse${isLive ? '' : ' idle'}`}
        title={isLive ? 'Updating live while job runs' : 'Dashboard data'}
      />
    </header>
  );
}

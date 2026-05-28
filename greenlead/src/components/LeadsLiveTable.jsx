import { useMemo, useState } from 'react';

const COLS = [
  { key: 'lead_score', label: 'Score', sortNum: true, w: 72 },
  { key: 'company_name', label: 'Company', w: 200 },
  { key: 'phone', label: 'Phone', mono: true },
  { key: 'city', label: 'City' },
  { key: 'state', label: 'St' },
  { key: 'crew_count_estimate', label: 'Crews', sortNum: true },
  { key: 'monthly_profit_estimate', label: 'Profit/mo', sortNum: true, money: true },
  { key: 'rival_automation', label: 'Rival SW' },
  { key: 'google_rating', label: 'Google', sortNum: true },
  { key: 'sales_status', label: 'Status' },
];

function scoreClass(score) {
  const n = Number(score) || 0;
  if (n >= 75) return 'score-hot';
  if (n >= 50) return 'score-warm';
  if (n >= 25) return 'score-cool';
  return 'score-cold';
}

function fmtMoney(n) {
  if (n == null || n === '') return '—';
  return `$${Number(n).toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
}

export default function LeadsLiveTable({ rows, selectedId, onSelect }) {
  const [sortKey, setSortKey] = useState('lead_score');
  const [sortDir, setSortDir] = useState(-1);
  const [search, setSearch] = useState('');

  const sorted = useMemo(() => {
    let list = rows.filter((r) => {
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        r.company_name?.toLowerCase().includes(q) ||
        r.city?.toLowerCase().includes(q) ||
        r.state?.toLowerCase().includes(q) ||
        r.phone?.includes(q)
      );
    });
    const col = COLS.find((c) => c.key === sortKey);
    list = [...list].sort((a, b) => {
      const av = a[sortKey];
      const bv = b[sortKey];
      if (col?.sortNum) {
        return ((Number(av) || 0) - (Number(bv) || 0)) * sortDir;
      }
      return String(av || '').localeCompare(String(bv || '')) * sortDir;
    });
    return list;
  }, [rows, sortKey, sortDir, search]);

  function toggleSort(key) {
    if (sortKey === key) setSortDir((d) => -d);
    else {
      setSortKey(key);
      setSortDir(-1);
    }
  }

  function cell(col, row) {
    const v = row[col.key];
    if (col.key === 'lead_score') {
      return (
        <span className={`score-pill ${scoreClass(v)}`} title="Priority score">
          {v ?? '—'}
        </span>
      );
    }
    if (col.key === 'google_rating') {
      if (v == null) return '—';
      return `★ ${v} (${row.google_review_count || 0})`;
    }
    if (col.money) return fmtMoney(v);
    if (col.key === 'crew_count_estimate') {
      return v != null ? `~${v}` : '—';
    }
    if (col.key === 'rival_automation') {
      return v ? (
        <span className="badge badge-warn">{String(v).slice(0, 18)}</span>
      ) : (
        <span className="badge">No</span>
      );
    }
    if (col.key === 'sales_status') {
      return <span className="badge">{v || 'new'}</span>;
    }
    return v || '—';
  }

  return (
    <div className="live-table-panel">
      <div className="live-toolbar">
        <input
          type="search"
          className="live-search"
          placeholder="Search company, city, phone…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <span className="live-count">
          {sorted.length} of {rows.length} shown
        </span>
      </div>

      <div className="live-table-wrap">
        <table className="live-table">
          <thead>
            <tr>
              {COLS.map((col) => (
                <th
                  key={col.key}
                  onClick={() => toggleSort(col.key)}
                  className={sortKey === col.key ? (sortDir === 1 ? 'asc' : 'desc') : ''}
                  style={col.w ? { minWidth: col.w } : undefined}
                >
                  {col.label}
                  <span className="sort-icon" />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sorted.map((row) => (
              <tr
                key={row.id}
                className={selectedId === row.id ? 'selected' : ''}
                onClick={() => onSelect?.(row)}
              >
                {COLS.map((col) => (
                  <td key={col.key} className={col.mono ? 'mono' : ''} title={String(row[col.key] || '')}>
                    {cell(col, row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {!sorted.length && (
          <div className="live-empty">
            <p>No leads match your filters. Run a scrape or lower min score.</p>
          </div>
        )}
      </div>
    </div>
  );
}

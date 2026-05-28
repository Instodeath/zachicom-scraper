import { useMemo } from 'react';
import LeadsLiveTable from './LeadsLiveTable';

function sortByRecent(rows) {
  return [...rows].sort((a, b) => {
    const ta = Date.parse(a.updated_at || a.created_at || 0) || 0;
    const tb = Date.parse(b.updated_at || b.created_at || 0) || 0;
    return tb - ta;
  });
}

export default function LiveJobFeed({ job, leads, rivals, onSelectLead }) {
  const recent = useMemo(() => sortByRecent(leads).slice(0, 50), [leads]);

  const withRivals = useMemo(
    () => leads.filter((l) => l.rival_automation || l.rival_manual_override === 1).length,
    [leads]
  );

  if (!job || !['queued', 'running'].includes(job.status)) return null;

  const pct = job.total > 0 ? Math.round((job.progress / job.total) * 100) : null;
  const isRivalPhase = /rival/i.test(job.message || '');

  return (
    <section className="live-job-feed card" aria-live="polite">
      <div className="live-job-feed-head">
        <div>
          <h2 className="live-job-feed-title">
            <span className="live-dot" aria-hidden />
            Live results
          </h2>
          <p className="live-job-feed-sub">
            {isRivalPhase
              ? 'Rival software updates as each company is scanned — no need to wait for the bar to finish.'
              : 'New leads appear here as each business is enriched and saved.'}
          </p>
        </div>
        <div className="live-job-feed-stats">
          <span>
            <strong>{leads.length}</strong> leads
          </span>
          <span>
            <strong>{rivals.length}</strong> rivals
          </span>
          <span>
            <strong>{withRivals}</strong> w/ competitor SW
          </span>
          {pct != null && (
            <span className="mono">
              {pct}%
            </span>
          )}
        </div>
      </div>
      <LeadsLiveTable rows={recent} onSelect={onSelectLead} />
    </section>
  );
}

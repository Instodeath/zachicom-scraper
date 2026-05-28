import { api } from '../api';

export default function JobProgress({ job, liveCounts }) {
  if (!job) return null;

  const pct = job.total > 0 ? Math.round((job.progress / job.total) * 100) : 0;

  return (
    <div className="card job-progress">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <strong>{job.type.replace(/_/g, ' ')}</strong>
        <span className={`badge ${job.status === 'running' ? 'badge-blue' : job.status === 'completed' ? 'badge-green' : 'badge-warn'}`}>
          {job.status}
        </span>
      </div>
      <p style={{ margin: '0.5rem 0', color: 'var(--muted)', fontSize: '0.9rem' }}>{job.message}</p>
      {liveCounts && ['queued', 'running'].includes(job.status) && (
        <p className="job-live-counts">
          <span><strong>{liveCounts.leads}</strong> leads in database</span>
          {liveCounts.withRivals != null && (
            <span><strong>{liveCounts.withRivals}</strong> with rival software</span>
          )}
        </p>
      )}
      {job.total > 0 && (
        <div className="progress-bar">
          <div className="progress-fill" style={{ width: `${pct}%` }} />
        </div>
      )}
      {job.error && <p className="alert alert-warn" style={{ marginTop: '0.5rem' }}>{job.error}</p>}
      {['queued', 'running'].includes(job.status) && (
        <button type="button" className="btn btn-sm btn-ghost" style={{ marginTop: '0.5rem' }} onClick={() => api.cancelJob(job.id)}>
          Cancel
        </button>
      )}
    </div>
  );
}
